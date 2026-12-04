import { parseOpenApiSpec } from "../openApiParser";
import type { RequestPayload } from "../types";

const object = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const positiveInteger = (value: unknown, label: string): number => {
  const valueText = String(value ?? "").trim();
  const number = Number(valueText);
  if (!/^[1-9]\d*$/.test(valueText) || !Number.isSafeInteger(number)) throw new Error(`${label} must be a positive whole number.`);
  return number;
};

export function frameworkNames(env: NodeJS.ProcessEnv = process.env) {
  return {
    authentication: { flow: env.AUTH_FRAMEWORK_SHARED_FLOW?.trim() || "SF-FW-Authentication", kvm: env.AUTH_FRAMEWORK_KVM?.trim() || "KVM-Auth-Config", clientIdVariable: env.AUTH_FRAMEWORK_CLIENT_ID_VARIABLE?.trim() || "verifyapikey.VA-VerifyAPIMech.client_id" },
    cors: { flow: env.CORS_FRAMEWORK_SHARED_FLOW?.trim() || "SF-FW-CORS", kvm: env.CORS_FRAMEWORK_KVM?.trim() || "KVM-CORS-Config" },
    spike: { flow: env.SPIKE_FRAMEWORK_SHARED_FLOW?.trim() || "SF-FW-Spike-Arrest", kvm: env.SPIKE_FRAMEWORK_KVM?.trim() || "KVM-Spike-Arrest-Config" },
    quota: { flow: env.QUOTA_FRAMEWORK_SHARED_FLOW?.trim() || "SF-FW-Quota", kvm: env.QUOTA_FRAMEWORK_KVM?.trim() || "KVM-Quota-Config" },
  };
}

export type FrameworkPlan = { entries: Array<{ kvm: string; value: unknown }>; flows: string[]; corsEnabled: boolean; trafficEnabled: boolean };

export function frameworkPlan(payload: RequestPayload): FrameworkPlan | null {
  const security = object(payload.policies.wizardSecurity);
  if (security.approach !== "framework") return null;
  const names = frameworkNames();
  const spec = parseOpenApiSpec(payload.specContent);
  const operations = spec.resources.flatMap((resource) => resource.operations.map((operation) => ({ method: operation.method.toUpperCase(), path: resource.path })));
  const rules = Array.isArray(security.authenticationRules) ? security.authenticationRules : [];
  if (!operations.length || rules.length !== operations.length) throw new Error("Select authentication for every API operation.");
  const keyed = new Map<string, string>();
  for (const item of rules) {
    const rule = object(item), method = text(rule.method).toUpperCase(), path = text(rule.url), mechanism = text(rule.securityMechanism);
    if (!method || !path || keyed.has(JSON.stringify([method, path]))) throw new Error("Authentication rules must identify each operation exactly once.");
    if (mechanism !== "API Key") throw new Error("The deployed authentication framework must be updated and verified before Basic Authentication, OAuth, or JWT can be provisioned. Only API Key is currently supported.");
    if (/[{}*]/.test(path)) throw new Error("The current authentication shared flow cannot safely match parameterized paths. Update and verify the shared flow before provisioning this API.");
    keyed.set(JSON.stringify([method, path]), "VerifyAPI");
  }
  const mapped = operations.map(({ method, path }) => {
    const mechanism = keyed.get(JSON.stringify([method, path]));
    if (!mechanism) throw new Error(`Select authentication for ${method} ${path}.`);
    return { method, url: path, securityMechanism: mechanism };
  });
  const entries: FrameworkPlan["entries"] = [{ kvm: names.authentication.kvm, value: mapped }];
  const flows = [names.authentication.flow];
  if (security.trafficEnabled === true) {
    const limit = positiveInteger(security.quota, "Quota limit");
    const interval = positiveInteger(object(security.quotaConfiguration).interval, "Quota interval");
    const unit = text(security.quotaUnit);
    if (!["minute", "hour", "day", "week", "month"].includes(unit)) throw new Error("Choose a valid quota period.");
    const rate = positiveInteger(security.spike, "Spike arrest rate");
    const spikeUnit = text(security.spikeUnit);
    if (!["second", "minute"].includes(spikeUnit)) throw new Error("Choose a valid spike arrest period.");
    entries.push({ kvm: names.spike.kvm, value: { spike: { rate: `${rate}${spikeUnit === "second" ? "ps" : "pm"}` } } }, { kvm: names.quota.kvm, value: { quota: { allow: limit, interval, timeunit: unit } } });
    flows.push(names.spike.flow, names.quota.flow);
  }
  if (security.cors === true) {
    const config = object(security.corsConfiguration);
    const origins = text(config.origins), methods = text(config.methods), headers = text(config.headers);
    if (!origins || !methods || !headers) throw new Error("Enter allowed CORS origins, methods, and headers.");
    if (/[\r\n]/.test(origins + methods + headers)) throw new Error("CORS configuration cannot contain line breaks.");
    const originList = origins.split(",").map((value: string) => value.trim());
    const methodList = methods.split(",").map((value: string) => value.trim());
    const headerList = headers.split(",").map((value: string) => value.trim());
    if (originList.some((value: string) => value !== "*" && !/^https?:\/\/[^\s,/?#]+(?::[0-9]+)?$/.test(value))) throw new Error("Enter valid CORS origins separated by commas.");
    if (methodList.some((value: string) => !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "CONNECT", "TRACE"].includes(value))) throw new Error("Enter valid uppercase CORS methods separated by commas.");
    if (headerList.some((value: string) => !/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(value))) throw new Error("Enter valid CORS header names separated by commas.");
    if (config.allowCredentials === true && origins.split(",").some((value: string) => value.trim() === "*")) throw new Error("CORS credentials cannot be used with a wildcard origin.");
    entries.push({ kvm: names.cors.kvm, value: { allowedOrigins: origins, allowedMethods: methods, allowedHeaders: headers, allowCredentials: config.allowCredentials === true } });
    flows.push(names.cors.flow);
  }
  const allNames = [...flows, ...entries.map((entry) => entry.kvm)];
  if (allNames.some((name) => !/^[A-Za-z0-9._-]+$/.test(name))) throw new Error("A configured framework shared flow or KVM name is invalid.");
  if (!/^[A-Za-z0-9._-]+$/.test(names.authentication.clientIdVariable)) throw new Error("The framework client ID variable name is invalid.");
  if (new Set(entries.map((entry) => entry.kvm)).size !== entries.length) throw new Error("Framework KVM names must be distinct.");
  return { entries, flows, corsEnabled: security.cors === true, trafficEnabled: security.trafficEnabled === true };
}
