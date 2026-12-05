const test = require("node:test");
const assert = require("node:assert/strict");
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
