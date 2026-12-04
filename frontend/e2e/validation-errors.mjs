// Read-only UI validation test: all backend calls are intercepted.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" });
const page = await browser.newPage();
const spec = { specVersion: "3.0.0", title: "Example", version: "1.0", description: "Example API", basePath: "/unique", resources: [], totalOperations: 0, schemaCount: 0 };
await page.route("**/api/**", async (route) => {
  const pathname = new URL(route.request().url()).pathname;
  const data = pathname.endsWith("/health") ? { success: true, mode: "apigee", dryRun: true, org: "test" }
    : pathname.endsWith("/environments") ? { data: ["eval"] }
    : pathname.endsWith("/resources") ? { data: { proxies: ["taken"], basePaths: ["/taken"], targets: [], products: [], developers: [], apps: [], sharedFlows: {} } }
    : pathname.endsWith("/specs/validate") ? { data: spec }
    : { data: [] };
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
});
try {
  await page.goto(process.env.APP_URL || "http://localhost:5173");
  await page.getByRole("button", { name: "Create API", exact: true }).first().click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "test.yaml", mimeType: "text/yaml", buffer: Buffer.from("openapi: 3.0.0\ninfo:\n  title: Example\n  version: '1.0'\npaths: {}\n") });
  await page.getByRole("button", { name: "Validate & Lint YAML" }).click();
  await page.getByText("OpenAPI specification validated by the backend.", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.locator("#api-details-editor").waitFor();
  await page.getByRole("button", { name: "Edit details" }).click();
  const proxy = page.locator(".field").filter({ has: page.getByText("Proxy Name *", { exact: true }) }).locator("input");
  const base = page.locator(".field").filter({ has: page.getByText("Base Path *", { exact: true }) }).locator("input");
  await proxy.fill("invalid-Name");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  assert.equal(await page.getByText("Use lowercase letters, numbers and hyphens; start with a letter or number.").count(), 1);
  assert.equal(await page.getByText("Complete all required API Details fields before saving.").count(), 0);
  await proxy.fill("unique-proxy");
  await base.fill("/taken");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  assert.equal(await page.getByText("This base path already exists in eval.").count(), 1);
  assert.equal(await page.locator(".notice-error, .edit-required-message").count(), 0);
  await base.fill("/unique");
  await proxy.fill("taken");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  assert.equal(await page.getByText("A proxy with this name already exists.").count(), 1);
  assert.equal(await page.locator(".notice-error, .edit-required-message").count(), 0);
  await proxy.fill("unique-proxy");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Framework", exact: true }).click();
  assert.equal(await page.locator("#policies-editor").getByRole("heading", { name: "Shared Flows" }).isVisible(), true);
  assert.equal(await page.locator("#policies-editor").getByRole("heading", { name: "Traffic Management" }).count(), 0);
  assert.equal(await page.getByText("Framework shared flows and quota/spike value mappings have not been configured.", { exact: false }).count(), 1);
  await page.locator("#security-editor").getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "API Key", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "Basic Authentication", exact: true }).count(), 1);
  await page.getByRole("button", { name: /External Consumer/ }).click();
  assert.equal(await page.getByRole("button", { name: "OAuth 2.0", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "JWT", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "Basic Authentication", exact: true }).count(), 0);
  await page.locator("#security-editor").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Policies", exact: true }).click();
  assert.equal(await page.locator("#policies-editor").getByRole("heading", { name: "Shared Flows" }).isVisible(), true);
  await page.locator("#security-editor").getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await page.getByRole("checkbox", { name: "API Key", exact: true }).count(), 1);
  await page.getByRole("checkbox", { name: "OAuth 2.0", exact: true }).check();
  assert.equal(await page.getByRole("checkbox", { name: "API Key", exact: true }).isChecked(), true);
  assert.equal(await page.getByRole("checkbox", { name: "OAuth 2.0", exact: true }).isChecked(), true);
  await page.getByRole("checkbox", { name: "OAuth 2.0", exact: true }).uncheck();
  await page.locator("#security-editor").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const product = page.locator("#product-editor").locator("..");
  await product.getByRole("button", { name: "Choose Existing" }).click();
  await product.getByRole("button", { name: "Edit", exact: true }).click();
  await product.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal(await page.getByText("Select an existing API product.", { exact: true }).count(), 1);
  assert.equal(await page.locator(".notice-error, .edit-required-message").count(), 0);
  console.log("Validation error display checks passed.");
} finally { await browser.close(); }
