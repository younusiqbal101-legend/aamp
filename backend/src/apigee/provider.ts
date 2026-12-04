import fs from "node:fs/promises";
import path from "node:path";
import { logLine } from "../log";
import type { ProvisioningProvider, ResourceCatalog } from "../provisioning";
import { type ProvisioningRequest } from "../types";
import { buildProxyBundle, SUPPORTED_AUTH, type BuiltBundle } from "./bundle";
import { ApigeeClient, ApigeeError, enc } from "./client";
import type { ApigeeConfig } from "./config";
import { frameworkPlan } from "./framework";

const NAME_RE = /^[A-Za-z0-9._-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOST_RE = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const names = (list: unknown, key: string): string[] =>
  (Array.isArray(list) ? list : [])
    .map((item) => (typeof item === "string" ? item : item?.[key] ?? item?.name))
    .filter((n): n is string => typeof n === "string")
    .sort();

export class ApigeeProvider implements ProvisioningProvider {
  readonly name = "apigee";
  readonly dryRun: boolean;
  readonly org: string;
  private client: ApigeeClient;
  private cfg: ApigeeConfig;
  // Generated bundles are kept between step 1 (build) and step 2 (upload).
  private bundles = new Map<string, BuiltBundle>();

  constructor(cfg: ApigeeConfig) {
    this.cfg = cfg;
    this.dryRun = cfg.dryRun;
    this.org = cfg.org;
    this.client = new ApigeeClient(cfg);
  }

  private orgPath = () => `/organizations/${enc(this.cfg.org)}`;
  private envPath = (env: string) => `${this.orgPath()}/environments/${enc(env)}`;

  async execute(step: number, request: ProvisioningRequest): Promise<void> {
    switch (step) {
      case 1: return this.validate(request);
      case 2: return this.importProxy(request);
      case 3: return this.provisionProduct(request);
      case 4: return this.provisionDeveloper(request);
      case 5: return this.provisionApp(request);
      case 6: return this.provisionTargetServer(request);
      case 7: return this.checkSharedFlows(request);
      case 8: return this.deploy(request);
      case 9: return this.verify(request);
      default: throw new Error(`Unknown pipeline step ${step}`);
    }
  }

  /** Called when a request finishes (success or failure) to free memory. */
  onFinish(request: ProvisioningRequest): void {
    this.bundles.delete(request.id);
  }

  /* ---------------- live catalogue for the UI dropdowns ---------------- */

  async listEnvironments(): Promise<string[]> {
    const { data } = await this.client.call("GET", `${this.orgPath()}/environments`);
    return names(data, "name");
  }

  async listDeveloperApps(email: string): Promise<string[]> {
    const { data } = await this.client.call("GET", `${this.orgPath()}/developers/${enc(email)}/apps`, { query: { expand: "true" } });
    return names(Array.isArray(data) ? data : data.app ?? data.apps, "name");
  }

  async listAppsWithOwners(): Promise<Array<{ name: string; email: string }>> {
    const { data } = await this.client.call("GET", `${this.orgPath()}/developers`, { query: { expand: "true" } });
    const emails = names(Array.isArray(data) ? data : data.developer, "email");
    const lists = await Promise.all(emails.map(async (email) =>
      (await this.listDeveloperApps(email)).map((name) => ({ name, email }))
    ));
    return lists.flat().sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
  }

  async listDeployedBasePaths(env: string): Promise<string[]> {
    const { data } = await this.client.call("GET", `${this.envPath(env)}/deployments`);
    const deployments = data.deployments ?? [];
    if (!Array.isArray(deployments)) throw new Error("Invalid deployment list returned by Apigee.");
    const paths = await Promise.all(deployments.map(async (deployment: any) => {
      const proxy = deployment.apiProxy;
      const revision = deployment.revision;
      if (typeof proxy !== "string" || !revision) throw new Error("A deployed proxy is missing its name or revision; cannot validate base paths.");
      const { data: metadata } = await this.client.call("GET", `${this.orgPath()}/apis/${enc(proxy)}/revisions/${enc(String(revision))}`);
      if (!Array.isArray(metadata.basepaths) || !metadata.basepaths.length || metadata.basepaths.some((value: unknown) => typeof value !== "string")) {
        throw new Error(`Cannot determine base paths for deployed proxy "${proxy}" revision ${revision}.`);
      }
      return metadata.basepaths as string[];
    }));
    return [...new Set(paths.flat())].sort();
  }

  async listResources(env: string): Promise<ResourceCatalog> {
    const org = this.orgPath();
    const [proxies, products, developers, apps, targets, flows] = await Promise.all([
      this.client.call("GET", `${org}/apis`),
      this.client.call("GET", `${org}/apiproducts`),
      this.client.call("GET", `${org}/developers`),
      this.client.call("GET", `${org}/apps`, { query: { expand: "true" } }),
      this.client.call("GET", `${this.envPath(env)}/targetservers`),
      this.client.call("GET", `${org}/sharedflows`),
    ]);
    const proxyNames = names(proxies.data.proxies ?? proxies.data, "name");
    const basePaths = await this.listDeployedBasePaths(env);
    return {
      basePaths,
      proxies: proxyNames,
      products: names(products.data.apiProduct, "name"),
      developers: names(developers.data.developer, "email"),
      apps: names(apps.data.app, "name"),
      targets: names(targets.data, "name"),
      sharedFlows: { [env]: names(flows.data.sharedFlows ?? flows.data.proxies, "name") },
    };
  }

  /* ---------------- 1. validate ---------------- */

  private async validate(req: ProvisioningRequest): Promise<void> {
    const p = req.payload;
    const problems: string[] = [];

    const framework = frameworkPlan(p);
    const security = p.policies.wizardSecurity as { approach?: string; authMethods?: unknown } | undefined;
    if (security?.approach === "policies" && (!Array.isArray(security.authMethods) || security.authMethods.length !== 1 || security.authMethods[0] !== "API Key")) {
      problems.push("only a single API Key authentication policy is supported for provisioning");
    }

    if (!framework && !SUPPORTED_AUTH.includes(p.authType)) {
      problems.push(
        `authentication "${p.authType}" is not supported for real provisioning yet (supported: ${SUPPORTED_AUTH.join(", ")})`
      );
    }
    if (!p.basePath.startsWith("/")) problems.push('base path must start with "/"');
    if (!NAME_RE.test(p.product.name)) problems.push("API product name is missing or has invalid characters");
    if (!EMAIL_RE.test(p.developer.email)) problems.push("developer e-mail is invalid");
    if (p.developer.mode === "new" && !p.developer.firstName?.trim()) problems.push("developer first name is required");
    if (p.developer.mode === "new" && !p.developer.lastName?.trim()) problems.push("developer last name is required");
    if (p.developer.mode === "new" && !NAME_RE.test(p.developer.name)) problems.push("developer username is missing or has invalid characters");
    if (!NAME_RE.test(p.developerApp.name)) problems.push("developer app name is missing or has invalid characters");
    if (!NAME_RE.test(p.target.name)) problems.push("target server name is missing or has invalid characters");
    if (p.target.mode === "new") {
      if (!HOST_RE.test(p.target.host ?? "")) problems.push("target host must be a valid hostname without a protocol or path");
      const port = Number(p.target.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("target port must be between 1 and 65535");
    }
    if (problems.length) throw new Error(`Invalid request: ${problems.join("; ")}.`);

    const bundle = await buildProxyBundle(p);
    this.bundles.set(req.id, bundle);
    logLine(req, `Generated proxy bundle: ${bundle.flows.length} flows, ${bundle.policies.length} policies.`);

    if (this.dryRun) {
      logLine(req, `DRY RUN: skipping the Apigee access check for org "${this.cfg.org}".`);
      return;
    }
    await this.client.call("GET", this.orgPath());
    try {
      await this.client.call("GET", this.envPath(p.environment));
    } catch (error) {
      if (error instanceof ApigeeError && error.status === 404) {
        const available = await this.listEnvironments().catch(() => []);
        throw new Error(
          `Environment "${p.environment}" does not exist in Apigee organization "${this.cfg.org}". ` +
            (available.length
              ? `Available environments: ${available.join(", ")}. Choose one of them in Step 2.`
              : "Check the environment name in the Apigee console.")
        );
      }
      throw error;
    }
    if (framework) {
      for (const flow of framework.flows) {
        const deployed = await this.client.call("GET", `${this.envPath(p.environment)}/sharedflows/${enc(flow)}/deployments`, { allow: [404] });
        if (deployed.status !== 200 || !Array.isArray(deployed.data.deployments) || !deployed.data.deployments.length) throw new Error(`Framework shared flow "${flow}" is not deployed in "${p.environment}".`);
      }
      for (const entry of framework.entries) {
        const mapPath = `${this.envPath(p.environment)}/keyvaluemaps/${enc(entry.kvm)}`;
        const map = await this.client.call("GET", mapPath, { allow: [404] });
        if (map.status === 404) throw new Error(`Framework KVM "${entry.kvm}" does not exist in "${p.environment}".`);
        const existing = await this.client.call("GET", `${mapPath}/entries/${enc(p.apiName)}`, { allow: [404] });
        if (existing.status !== 404) throw new Error(`KVM "${entry.kvm}" already contains an entry for proxy "${p.apiName}". Existing configuration will not be overwritten.`);
      }
    }
    const [proxy, product, target] = await Promise.all([
      this.client.call("GET", `${this.orgPath()}/apis/${enc(p.apiName)}`, { allow: [404] }),
      this.client.call("GET", `${this.orgPath()}/apiproducts/${enc(p.product.name)}`, { allow: [404] }),
      this.client.call("GET", `${this.envPath(p.environment)}/targetservers/${enc(p.target.name)}`, { allow: [404] }),
    ]);
    if (proxy.status !== 404) throw new Error(`API proxy "${p.apiName}" already exists.`);
    if (p.product.mode === "new" && product.status !== 404) throw new Error(`API product "${p.product.name}" already exists.`);
    if (p.target.mode === "new" && target.status !== 404) throw new Error(`Target server "${p.target.name}" already exists in "${p.environment}".`);
    const basePaths = await this.listDeployedBasePaths(p.environment);
    const normalizePath = (value: string) => value.trim().replace(/\/+$/, "") || "/";
    if (basePaths.some((existing) => normalizePath(existing) === normalizePath(p.basePath))) throw new Error(`Base path "${p.basePath}" already exists in "${p.environment}".`);
    if (p.developer.mode === "new") {
      const developer = await this.client.call("GET", `${this.orgPath()}/developers/${enc(p.developer.email)}`, { allow: [404] });
      if (developer.status !== 404) throw new Error(`Developer "${p.developer.email}" already exists.`);
    }
    if (p.developerApp.mode === "new" && p.developer.mode === "existing") {
      const app = await this.client.call("GET", `${this.orgPath()}/developers/${enc(p.developer.email)}/apps/${enc(p.developerApp.name)}`, { allow: [404] });
      if (app.status !== 404) throw new Error(`Developer app "${p.developerApp.name}" already exists for "${p.developer.email}".`);
    }
    if (p.developerApp.mode === "existing") {
      if (p.developer.mode !== "existing") throw new Error("An existing app requires an existing developer who owns it.");
      const app = await this.client.call("GET", `${this.orgPath()}/developers/${enc(p.developer.email)}/apps/${enc(p.developerApp.name)}`, { allow: [404] });
      if (app.status === 404) throw new Error(`Developer app "${p.developerApp.name}" does not belong to "${p.developer.email}".`);
    }
    logLine(req, `Apigee org "${this.cfg.org}" and environment "${p.environment}" are reachable.`);
  }

  /* ---------------- 2. import proxy ---------------- */

  private async importProxy(req: ProvisioningRequest): Promise<void> {
    const bundle = this.bundles.get(req.id);
    if (!bundle) throw new Error("Proxy bundle was not generated.");
    const api = req.payload.apiName;

    if (this.dryRun) {
      await fs.mkdir(this.cfg.bundleDir, { recursive: true });
      const file = path.join(this.cfg.bundleDir, `${api}-${req.id}.zip`);
      await fs.writeFile(file, bundle.buffer);
      req.result.bundlePath = file;
      req.result.revision = "1";
      logLine(req, `DRY RUN: would import "${api}" into Apigee. Bundle saved to ${file}`);
      return;
    }

    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bundle.buffer)], { type: "application/zip" }), `${api}.zip`);
    const { data } = await this.client.call("POST", `${this.orgPath()}/apis`, {
      query: { name: api, action: "import" },
      form,
    });
    req.result.revision = String(data.revision);
    logLine(req, `Imported proxy "${api}" as revision ${data.revision}.`);
  }

  /* ---------------- 3. API product ---------------- */

  private async provisionProduct(req: ProvisioningRequest): Promise<void> {
    const { product, environment: env, apiName: api } = req.payload;
    const base = `${this.orgPath()}/apiproducts/${enc(product.name)}`;

    if (this.dryRun) {
      return logLine(req, `DRY RUN: would ${product.mode === "new" ? "create" : "update"} API product "${product.name}" with proxy "${api}" in "${env}".`);
    }
    const existing = await this.client.call("GET", base, { allow: [404] });

    if (existing.status === 404) {
      if (product.mode === "existing") throw new Error(`API product "${product.name}" does not exist.`);
      await this.client.call("POST", `${this.orgPath()}/apiproducts`, {
        json: {
          name: product.name,
          displayName: product.displayName || product.name,
          description: product.description ?? "",
          approvalType: "auto",
          environments: [env],
          proxies: [api],
          attributes: [{ name: "access", value: "private" }],
        },
      });
      return logLine(req, `Created API product "${product.name}".`);
    }

    // Keep operation-group products in their existing representation.
    const body = existing.data;
    const resourcePath = (product.resourcePath || "/**").trim();
    const methods = (product.methods || "").split(",").map((method) => method.trim().toUpperCase()).filter(Boolean);
    if (!resourcePath.startsWith("/")) throw new Error("Product operation path must begin with /.");
    const environments: string[] = Array.isArray(body.environments) ? [...body.environments] : [];
    if (environments.length && !environments.includes(env)) environments.push(env);
    if (body.operationGroup) {
      const group = body.operationGroup;
      if (group.operationConfigType && group.operationConfigType !== "proxy") throw new Error("Cannot add an API proxy to a remote-service operation group.");
      const configs = Array.isArray(group.operationConfigs) ? [...group.operationConfigs] : [];
      const alreadyIncluded = configs.some((config: any) => config.apiSource === api && (config.operations ?? []).some((operation: any) => operation.resource === resourcePath && JSON.stringify([...(operation.methods ?? [])].sort()) === JSON.stringify([...methods].sort())));
      if (!alreadyIncluded) configs.push({ apiSource: api, operations: [{ resource: resourcePath, ...(methods.length ? { methods } : {}) }] });
      const updated = { ...body, environments, operationGroup: { ...group, operationConfigs: configs } };
      delete updated.proxies;
      delete updated.apiResources;
      await this.client.call("PUT", base, { json: updated });
      return logLine(req, `Associated "${api}" path "${resourcePath}" with existing API product "${product.name}".`);
    }
    const proxies: string[] = Array.isArray(body.proxies) ? [...body.proxies] : [];
    if (methods.length || resourcePath !== "/**") throw new Error("This API product uses legacy proxy settings, which cannot represent the selected path and methods separately. Update the product to use operation groups in Apigee first.");
    if (!proxies.length) throw new Error("This legacy product allows all proxies; adding a proxy list would restrict existing access. Configure an operation group in Apigee first.");
    if (!proxies.includes(api)) proxies.push(api);
    await this.client.call("PUT", base, { json: { ...body, proxies, environments } });
    logLine(req, `Added "${api}" (${env}) to existing API product "${product.name}".`);
  }

  /* ---------------- 4. developer ---------------- */

  private async provisionDeveloper(req: ProvisioningRequest): Promise<void> {
    const { developer } = req.payload;
    if (this.dryRun) {
      return logLine(req, `DRY RUN: would ${developer.mode === "new" ? "create or reuse" : "verify"} developer ${developer.email}.`);
    }
    const found = await this.client.call("GET", `${this.orgPath()}/developers/${enc(developer.email)}`, { allow: [404] });
    if (found.status !== 404) return logLine(req, `Developer ${developer.email} already exists; reusing it.`);
    if (developer.mode === "existing") throw new Error(`Developer "${developer.email}" does not exist.`);

    await this.client.call("POST", `${this.orgPath()}/developers`, {
      json: {
        email: developer.email,
        firstName: developer.firstName || developer.name || developer.email.split("@")[0],
        lastName: developer.lastName || "Developer",
        userName: developer.name || developer.email.split("@")[0],
      },
    });
    logLine(req, `Created developer ${developer.email}.`);
  }

  /* ---------------- 5. developer app ---------------- */

  private async provisionApp(req: ProvisioningRequest): Promise<void> {
    const { developer, developerApp: app, product } = req.payload;
    if (this.dryRun) {
      req.result.consumerKey = "DRY-RUN-NO-KEY-CREATED";
      return logLine(req, `DRY RUN: would ${app.mode === "new" ? "create" : "reuse"} app "${app.name}" for ${developer.email} with product "${product.name}".`);
    }
    const base = `${this.orgPath()}/developers/${enc(developer.email)}/apps/${enc(app.name)}`;
    const found = await this.client.call("GET", base, { allow: [404] });

    if (found.status === 404) {
      if (app.mode === "existing") throw new Error(`Developer app "${app.name}" does not exist for ${developer.email}.`);
      const created = await this.client.call("POST", `${this.orgPath()}/developers/${enc(developer.email)}/apps`, {
        json: { name: app.name, apiProducts: [product.name], ...(app.displayName ? { attributes: [{ name: "DisplayName", value: app.displayName }] } : {}) },
      });
      req.result.consumerKey = created.data.credentials?.[0]?.consumerKey;
      return logLine(req, `Created app "${app.name}" with product "${product.name}" and generated credentials.`);
    }

    const credential = (found.data.credentials ?? [])[0];
    if (!credential) throw new Error(`App "${app.name}" has no credentials to attach the product to.`);
    const products = new Set<string>(
      (credential.apiProducts ?? []).map((x: { apiproduct?: string }) => x.apiproduct).filter(Boolean)
    );
    products.add(product.name);
    await this.client.call("POST", `${base}/keys/${enc(credential.consumerKey)}`, {
      json: { apiProducts: [...products] },
    });
    req.result.consumerKey = credential.consumerKey;
    logLine(req, `Attached product "${product.name}" to existing app "${app.name}".`);
  }

  /* ---------------- 6. target server ---------------- */

  private async provisionTargetServer(req: ProvisioningRequest): Promise<void> {
    const { target, environment: env } = req.payload;
    if (this.dryRun) {
      return logLine(req, `DRY RUN: would ${target.mode === "new" ? "create or reuse" : "verify"} target server "${target.name}" in "${env}".`);
    }
    const base = `${this.envPath(env)}/targetservers`;
    const found = await this.client.call("GET", `${base}/${enc(target.name)}`, { allow: [404] });
    if (found.status !== 404) return logLine(req, `Target server "${target.name}" exists in "${env}"; reusing it.`);
    if (target.mode === "existing") throw new Error(`Target server "${target.name}" does not exist in "${env}".`);

    await this.client.call("POST", base, {
      json: {
        name: target.name,
        host: target.host,
        port: Number(target.port),
        isEnabled: true,
        sSLInfo: { enabled: target.sslEnabled },
      },
    });
    logLine(req, `Created target server "${target.name}" → ${target.host}.`);
  }

  /* ---------------- 7. shared flows ---------------- */

  private async checkSharedFlows(req: ProvisioningRequest): Promise<void> {
    const framework = frameworkPlan(req.payload);
    const flows = (Array.isArray((req.payload.policies as any).sharedFlows)
      ? ((req.payload.policies as any).sharedFlows as Array<{ name?: string } | string>)
      : []
    ).map((f) => (typeof f === "string" ? f : f?.name)).filter((n): n is string => !!n);
    for (const name of framework?.flows ?? []) if (!flows.includes(name)) flows.push(name);

    if (flows.length === 0) return logLine(req, "No shared flows selected.");
    if (this.dryRun) {
      logLine(req, `DRY RUN: would verify shared flows are deployed in "${req.payload.environment}": ${flows.join(", ")}.`);
      if (framework) logLine(req, `DRY RUN: would create proxy-name entries in: ${framework.entries.map((entry) => entry.kvm).join(", ")}.`);
      return;
    }

    for (const flow of flows) {
      const res = await this.client.call(
        "GET",
        `${this.envPath(req.payload.environment)}/sharedflows/${enc(flow)}/deployments`,
        { allow: [404] }
      );
      const deployed = res.status === 200 && (res.data.deployments ?? []).length > 0;
      if (!deployed) {
        throw new Error(`Shared flow "${flow}" is not deployed in "${req.payload.environment}". Deploy it first; the proxy cannot deploy without it.`);
      }
    }
    logLine(req, `Shared flows are deployed in "${req.payload.environment}": ${flows.join(", ")}.`);
    for (const entry of framework?.entries ?? []) {
      await this.client.call("POST", `${this.envPath(req.payload.environment)}/keyvaluemaps/${enc(entry.kvm)}/entries`, { json: { name: req.payload.apiName, value: JSON.stringify(entry.value) } });
      logLine(req, `Created configuration for proxy "${req.payload.apiName}" in KVM "${entry.kvm}".`);
    }
  }

  /* ---------------- 8. deploy ---------------- */

  private revisionPath(req: ProvisioningRequest): string {
    const { apiName, environment } = req.payload;
    return `${this.envPath(environment)}/apis/${enc(apiName)}/revisions/${enc(req.result.revision ?? "")}/deployments`;
  }

  private async deploy(req: ProvisioningRequest): Promise<void> {
    if (!req.result.revision) throw new Error("No proxy revision to deploy.");
    if (this.dryRun) {
      return logLine(req, `DRY RUN: would deploy "${req.payload.apiName}" revision ${req.result.revision} to "${req.payload.environment}".`);
    }
    const query: Record<string, string> = { override: "true" };
    if (this.cfg.deployServiceAccount) query.serviceAccount = this.cfg.deployServiceAccount;
    await this.client.call("POST", this.revisionPath(req), { query });
    logLine(req, `Deployment of revision ${req.result.revision} started in "${req.payload.environment}".`);
  }

  /* ---------------- 9. verify ---------------- */

  private async verify(req: ProvisioningRequest): Promise<void> {
    const { apiName, basePath } = req.payload;
    req.result.dryRun = this.dryRun;

    if (this.dryRun) {
      return logLine(req, "DRY RUN: nothing was changed in Apigee. Set APIGEE_DRY_RUN=false to provision for real.");
    }
    const deadline = Date.now() + this.cfg.deployTimeoutMs;
    let lastState = "";
    while (Date.now() < deadline) {
      const { data } = await this.client.call("GET", this.revisionPath(req));
      const state = String(data.state ?? "").toUpperCase();
      if (state !== lastState) logLine(req, `Deployment state: ${state || "UNKNOWN"}.`);
      lastState = state;

      if (state === "READY") {
        if (this.cfg.runtimeHost) {
          req.result.proxyUrl = `https://${this.cfg.runtimeHost}${basePath}`;
        }
        return logLine(req, `Deployment of "${apiName}" revision ${req.result.revision} is READY.`);
      }
      if (state === "ERROR") {
        const detail = (data.errors ?? []).map((e: { message?: string }) => e.message).filter(Boolean).join("; ");
        throw new Error(`Deployment failed: ${detail || "see the Apigee console for details"}`);
      }
      await sleep(this.cfg.pollIntervalMs);
    }
    throw new Error(`Deployment did not become READY within ${Math.round(this.cfg.deployTimeoutMs / 1000)}s.`);
  }
}
