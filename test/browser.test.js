const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createApp } = require("../server");

test("browser document upload, preview, reload, selection and deletion", async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const port = server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);

    await page.getByRole("button", { name: "Entrer comme technicien" }).click();
    await page.getByRole("button", { name: "Documents & Scan" }).click();
    await page.waitForSelector("#doc-file", { state: "attached" });

    await page.locator("#doc-file").setInputFiles([
      {
        name: "maintenance.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF")
      },
      {
        name: "pump.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
      }
    ]);

    await page.waitForSelector(".doc-item");
    assert.equal(await page.locator(".doc-item").count(), 2);

    const imageRadio = page.getByRole("radio", { name: "Sélectionner pump.png" });
    await imageRadio.check();
    await page.waitForSelector("#doc-preview img");
    assert.equal(await page.locator("#doc-preview img").count(), 1);

    const pdfRadio = page.getByRole("radio", { name: "Sélectionner maintenance.pdf" });
    await pdfRadio.click();
    await page.waitForTimeout(300);
    const previewHtml = await page.locator("#doc-preview").innerHTML();
    assert.equal(await page.locator("#doc-preview embed").count(), 1, previewHtml);

    await page.reload();
    await page.getByRole("button", { name: "Documents & Scan" }).click();
    await page.waitForSelector(".doc-item");
    assert.equal(await page.locator(".doc-item").count(), 2, "documents persist after reload");

    await page.getByRole("radio", { name: "Sélectionner maintenance.pdf" }).check();
    await page.getByRole("button", { name: "Analyser avec ChatGPT" }).click();
    await page.waitForSelector("#doc-notice");
    assert.match(await page.locator("#doc-notice").textContent(), /clé API OpenAI|clés API|Connectez/i);

    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Supprimer" }).last().click();
    await page.waitForFunction(() => document.querySelectorAll(".doc-item").length === 1);
    assert.equal(await page.locator(".doc-item").count(), 1);
  } finally {
    await browser.close();
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test("GitHub Pages keeps documents local and does not call unavailable backend APIs", async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const apiRequests = [];
  const failedRequests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.includes("/api/")) apiRequests.push(request.url());
  });
  page.on("requestfailed", request => failedRequests.push(request.url()));
  await page.route("https://mouaderrakitech-collab.github.io/**", async route => {
    const url = new URL(route.request().url());
    const file = url.pathname.endsWith("/pro6.js") ? "pro6.js"
      : url.pathname.endsWith("/favicon.svg") ? "favicon.svg"
      : url.pathname.endsWith("/maintenance-engineering-pro/") ? "index.html"
      : null;
    if (!file) return route.fulfill({ status: 404, body: "" });
    const contentType = file.endsWith(".js") ? "application/javascript" : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
    return route.fulfill({ status: 200, contentType, body: fs.readFileSync(path.join(__dirname, "..", file)) });
  });

  try {
    await page.goto("https://mouaderrakitech-collab.github.io/maintenance-engineering-pro/");
    assert.equal(await page.locator('meta[name="mobile-web-app-capable"]').getAttribute("content"), "yes");
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-capable"]').count(), 0);
    await page.getByRole("button", { name: "Entrer comme technicien" }).click();
    await page.getByRole("button", { name: "Documents & Scan" }).click();
    assert.match(await page.locator("#doc-notice").textContent(), /Mode GitHub Pages/);
    assert.equal(await page.locator("#chatgpt-api-key").count(), 0);

    await page.locator("#doc-file").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Local maintenance notes")
    });
    await page.waitForSelector(".doc-item");
    await page.getByRole("button", { name: "Analyser avec ChatGPT" }).click();
    assert.match(await page.locator("#doc-notice").textContent(), /nécessite le serveur backend/);
    assert.deepEqual(apiRequests, []);
    assert.deepEqual(failedRequests, []);
  } finally {
    await browser.close();
  }
});
