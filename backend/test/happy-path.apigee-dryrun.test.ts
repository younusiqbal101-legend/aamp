import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import JSZip from "jszip";
import { json, startServer, wizardPayload, waitForFinish } from "./helpers";

const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), "aamp-bundles-"));
process.env.PROVISIONING_MODE = "apigee";
process.env.APIGEE_ORG = "test-org";
process.env.APIGEE_DRY_RUN = "true";
process.env.APIGEE_BUNDLE_DIR = bundleDir;

describe("happy path (apigee provider, dry run)", () => {
  let server: Awaited<ReturnType<typeof startServer>>;

  before(async () => {
    const { default: app } = await import("../src/app");
    server = await startServer(app);
  });
  after(() => {
    server.close();
    fs.rmSync(bundleDir, { recursive: true, force: true });
  });

  it("health shows apigee dry-run", async () => {
    const { body } = await json(server.base, "/api/health");
    assert.equal(body.mode, "apigee");
    assert.equal(body.dryRun, true);
    assert.equal(body.org, "test-org");
  });

  it("completes all 9 steps and writes a valid proxy bundle", async () => {
    const created = await json(server.base, "/api/requests", {
      method: "POST",
      body: JSON.stringify(wizardPayload()),
    });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "COMPLETED", done.logs.join("\n"));
    assert.ok(done.operations.every((op: any) => op.status === "SUCCESS"));
    assert.ok(done.logs.some((l: string) => l.includes("DRY RUN")));

    const zip = await JSZip.loadAsync(fs.readFileSync(done.result.bundlePath));
    const names = Object.keys(zip.files);
    for (const expected of [
      "apiproxy/shipment-api.xml",
      "apiproxy/proxies/default.xml",
      "apiproxy/targets/default.xml",
      "apiproxy/policies/Verify-API-Key.xml",
      "apiproxy/policies/Quota-Default.xml",
      "apiproxy/policies/SpikeArrest-Default.xml",
      "apiproxy/policies/JSON-Threat-Protection.xml",
      "apiproxy/policies/CORS-Policy.xml",
      "apiproxy/policies/RF-Resource-Not-Found.xml",
    ]) {
      assert.ok(names.includes(expected), `missing ${expected}`);
    }

    const proxy = await zip.file("apiproxy/proxies/default.xml")!.async("string");
    assert.match(proxy, /<BasePath>\/shipment\/v1<\/BasePath>/);
    assert.match(proxy, /MatchesPath &quot;\/shipments\/\*&quot;/);
    assert.match(proxy, /<Flow name="GET-shipments-shipmentId">/);
    assert.match(proxy, /<Name>Verify-API-Key<\/Name>/);

    const target = await zip.file("apiproxy/targets/default.xml")!.async("string");
    assert.match(target, /<Server name="shipment-backend"\/>/);
  });

  it("uses the configured API key policy name and display name", async () => {
    const payload = wizardPayload();
    payload.policies = { ...payload.policies, wizardSecurity: { approach: "policies", authMethods: ["API Key"], authPolicyNames: { "API Key": { policyName: "Verify-Custom-Key", displayName: "Custom Key Verification" } } } } as typeof payload.policies;
    const created = await json(server.base, "/api/requests", { method: "POST", body: JSON.stringify(payload) });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "COMPLETED", done.logs.join("\n"));
    const zip = await JSZip.loadAsync(fs.readFileSync(done.result.bundlePath));
    const policy = await zip.file("apiproxy/policies/Verify-Custom-Key.xml")!.async("string");
    assert.match(policy, /<DisplayName>Custom Key Verification<\/DisplayName>/);
    const proxy = await zip.file("apiproxy/proxies/default.xml")!.async("string");
    assert.match(proxy, /<Name>Verify-Custom-Key<\/Name>/);
  });

  it("fails clearly for auth types it cannot generate", async () => {
    const created = await json(server.base, "/api/requests", {
      method: "POST",
      body: JSON.stringify(wizardPayload({ authType: "JWT" })),
    });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "FAILED");
    assert.ok(done.logs.some((l: string) => /not supported for real provisioning/.test(l)));
    assert.equal(done.operations[0].status, "FAILED");
  });

  it("does not provision an unconfigured framework as API key authentication", async () => {
    const created = await json(server.base, "/api/requests", {
      method: "POST",
      body: JSON.stringify(wizardPayload({ policies: { wizardSecurity: { approach: "framework" } } })),
    });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "FAILED");
    assert.equal(done.operations[0].status, "FAILED");
    assert.ok(done.logs.some((line: string) => line.includes("Select authentication for every API operation")));
    assert.equal(done.result.bundlePath, undefined);
  });

  it("generates framework callouts in the agreed order", async () => {
    const created = await json(server.base, "/api/requests", { method: "POST", body: JSON.stringify(wizardPayload({
      specContent: `openapi: 3.0.3\ninfo:\n  title: Test API\n  version: v1\npaths:\n  /items:\n    get:\n      responses:\n        '200':\n          description: OK\n`,
      policies: { wizardSecurity: { approach: "framework", authenticationRules: [{ method: "GET", url: "/items", securityMechanism: "API Key" }], trafficEnabled: true, quota: "100", quotaUnit: "day", quotaConfiguration: { interval: "1" }, spike: "10", spikeUnit: "second", cors: true, corsConfiguration: { origins: "https://example.org", methods: "GET, OPTIONS", headers: "apikey", allowCredentials: false } } },
    })) });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "COMPLETED", done.logs.join("\n"));
    const zip = await JSZip.loadAsync(fs.readFileSync(done.result.bundlePath));
    const proxy = await zip.file("apiproxy/proxies/default.xml")!.async("string");
    const ordered = ["FC-Framework-CORS", "FC-Framework-Spike-Arrest", "FC-Framework-Authentication", "AM-Framework-Client-Id", "FC-Framework-Quota"];
    for (let i = 1; i < ordered.length; i++) assert.ok(proxy.indexOf(`<Name>${ordered[i - 1]}</Name>`) < proxy.indexOf(`<Name>${ordered[i]}</Name>`));
    assert.ok(!zip.file("apiproxy/policies/Verify-API-Key.xml"));
  });

  it("rejects unsupported framework JWT instead of deploying without verification", async () => {
    const created = await json(server.base, "/api/requests", { method: "POST", body: JSON.stringify(wizardPayload({
      specContent: `openapi: 3.0.3\ninfo:\n  title: Test API\n  version: v1\npaths:\n  /items:\n    get:\n      responses:\n        '200':\n          description: OK\n`,
      policies: { wizardSecurity: { approach: "framework", authenticationRules: [{ method: "GET", url: "/items", securityMechanism: "JWT" }] } },
    })) });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "FAILED");
    assert.ok(done.logs.some((line: string) => line.includes("Only API Key is currently supported")));
  });

  it("rejects parameterized paths until the existing authentication framework can match them safely", async () => {
    const created = await json(server.base, "/api/requests", { method: "POST", body: JSON.stringify(wizardPayload({
      policies: { wizardSecurity: { approach: "framework", authenticationRules: [{ method: "GET", url: "/shipments", securityMechanism: "API Key" }, { method: "POST", url: "/shipments", securityMechanism: "API Key" }, { method: "GET", url: "/shipments/{shipmentId}", securityMechanism: "API Key" }] } },
    })) });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "FAILED");
    assert.ok(done.logs.some((line: string) => line.includes("cannot safely match parameterized paths")));
  });

  it("does not silently discard additional selected authentication policies", async () => {
    const created = await json(server.base, "/api/requests", {
      method: "POST",
      body: JSON.stringify(wizardPayload({ policies: { wizardSecurity: { approach: "policies", authMethods: ["API Key", "JWT"] } } })),
    });
    const done = await waitForFinish(server.base, created.body.data.id);
    assert.equal(done.status, "FAILED");
    assert.equal(done.operations[0].status, "FAILED");
    assert.ok(done.logs.some((line: string) => line.includes("only a single API Key authentication policy is supported")));
    assert.equal(done.result.bundlePath, undefined);
  });
});
