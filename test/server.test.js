const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createApp } = require("../server");

async function withServer(run) {
  const app = createApp();
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const port = server.address().port;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function sessionHeaders(base) {
  const config = await fetch(`${base}/api/config`);
  const setCookie = config.headers.get("set-cookie");
  assert.ok(setCookie, "A session cookie must be issued");
  const cookie = setCookie.split(";")[0];
  const csrf = await fetch(`${base}/api/csrf`, { headers: { cookie } });
  const body = await csrf.json();
  return { cookie, csrf: body.token };
}

test("public config exposes no secrets", async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/config`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal("googleClientId" in body, true);
    assert.equal(JSON.stringify(body).includes("OPENAI_OAUTH_CLIENT_SECRET"), false);
    assert.equal(JSON.stringify(body).includes("accessToken"), false);
  });
});

test("CSRF rejects untrusted state-changing requests", async () => {
  await withServer(async base => {
    const config = await fetch(`${base}/api/config`);
    const cookie = config.headers.get("set-cookie").split(";")[0];
    const response = await fetch(`${base}/api/documents/validate`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ name: "manual.txt", type: "text/plain", size: 12 })
    });
    assert.equal(response.status, 403);
  });
});

test("document validation accepts supported text and rejects unsafe content", async () => {
  await withServer(async base => {
    const { cookie, csrf } = await sessionHeaders(base);
    const headers = { "content-type": "application/json", cookie, "x-mepro-csrf": csrf };
    let response = await fetch(`${base}/api/documents/validate`, {
      method: "POST", headers,
      body: JSON.stringify({ name: "manual.txt", type: "text/plain", size: 12 })
    });
    assert.equal(response.status, 200);
    response = await fetch(`${base}/api/documents/validate`, {
      method: "POST", headers,
      body: JSON.stringify({ name: "bad.exe", type: "application/x-msdownload", size: 12 })
    });
    assert.equal(response.status, 415);
  });
});

test("document size limit is enforced", async () => {
  await withServer(async base => {
    const { cookie, csrf } = await sessionHeaders(base);
    const response = await fetch(`${base}/api/documents/validate`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-mepro-csrf": csrf },
      body: JSON.stringify({ name: "large.pdf", type: "application/pdf", size: 16 * 1024 * 1024 })
    });
    assert.equal(response.status, 413);
  });
});

test("document MIME validation accepts extension with empty or generic browser MIME", async () => {
  await withServer(async base => {
    const { cookie, csrf } = await sessionHeaders(base);
    const headers = { "content-type": "application/json", cookie, "x-mepro-csrf": csrf };
    for (const doc of [
      { name: "scan.pdf", type: "application/octet-stream", size: 100 },
      { name: "photo.jpg", type: "", size: 100 },
      { name: "notes.md", type: "text/x-markdown", size: 100 },
      { name: "photo.gif", type: "image/gif", size: 100 }
    ]) {
      const response = await fetch(`${base}/api/documents/validate`, {
        method: "POST", headers,
        body: JSON.stringify(doc)
      });
      assert.equal(response.status, doc.name === "photo.gif" ? 415 : 200);
    }
  });
});

test("private implementation and environment files are not statically public", async () => {
  await withServer(async base => {
    for (const route of ["/server.js", "/package.json", "/.env.example", "/test/server.test.js"]) {
      const response = await fetch(`${base}${route}`);
      assert.equal(response.status, 404);
    }
    const favicon = await fetch(`${base}/favicon.svg`);
    assert.equal(favicon.status, 200);
    assert.match(await favicon.text(), /<svg/);
  });
});

test("analysis requires an explicit connected account", async () => {
  await withServer(async base => {
    const { cookie, csrf } = await sessionHeaders(base);
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-mepro-csrf": csrf },
      body: JSON.stringify({ name: "manual.txt", type: "text/plain", size: 12, text: "Motor temperature exceeds limit." })
    });
    assert.equal(response.status, 401);
  });
});

test("Google and ChatGPT configuration failures are explicit", async () => {
  await withServer(async base => {
    const { cookie, csrf } = await sessionHeaders(base);
    let response = await fetch(`${base}/api/auth/google`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-mepro-csrf": csrf },
      body: JSON.stringify({ credential: "invalid" })
    });
    assert.equal(response.status, 503);
    response = await fetch(`${base}/api/auth/chatgpt/connect`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-mepro-csrf": csrf },
      body: JSON.stringify({ apiKey: "short" })
    });
    assert.equal(response.status, 400);
  });
});

test("frontend stores documents only in IndexedDB and sends only from explicit analysis", () => {
  const frontend = fs.readFileSync(path.join(__dirname, "..", "pro6.js"), "utf8");
  assert.match(frontend, /indexedDB\.open/);
  assert.match(frontend, /dbPut\(doc\)/);
  assert.match(frontend, /Aucun envoi réseau/);
  assert.match(frontend, /\/api\/analyze/);
  assert.match(frontend, /Analyser avec ChatGPT/);
  assert.doesNotMatch(frontend, /auth\/chatgpt\/start|auth\/chatgpt\/callback|accessToken|refreshToken|client_secret/i);
});
