const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const { OAuth2Client } = require("google-auth-library");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const ORIGIN = process.env.APP_ORIGIN || `http://localhost:${PORT}`;
const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
const SESSIONS = new Map();

function documentMime(name, suppliedType) {
  const ext = path.extname(String(name || "")).toLowerCase();
  const inferred = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".md": "text/markdown",
    ".markdown": "text/markdown"
  }[ext];
  if (inferred) {
    if (!suppliedType || suppliedType === "application/octet-stream") return inferred;
    if (suppliedType === inferred) return inferred;
    if ((ext === ".md" || ext === ".markdown") && suppliedType === "text/x-markdown") return "text/markdown";
    if ((ext === ".jpg" || ext === ".jpeg") && suppliedType === "image/pjpeg") return "image/jpeg";
    return null;
  }
  return null;
}

function loadEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadEnvFile();

function sessionCookieName() {
  return "mepro_session";
}

function createApp(options = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false
  }));
  app.use(express.json({ limit: "16mb" }));

  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  function getSession(req) {
    const cookies = (req.headers.cookie || "").split(";").map(v => v.trim()).filter(v => v.startsWith(sessionCookieName() + "="));
    let id = "";
    if (cookies.length === 1) {
      const raw = cookies[0].slice(cookies[0].indexOf("=") + 1);
      try { id = decodeURIComponent(raw); } catch { id = ""; }
    }
    if (!SESSIONS.has(id)) {
      const newId = crypto.randomBytes(24).toString("base64url");
      SESSIONS.set(newId, { csrf: crypto.randomBytes(24).toString("base64url") });
      req.newSessionId = newId;
      req.meproSessionId = newId;
    } else {
      req.meproSessionId = id;
    }
    return SESSIONS.get(req.newSessionId || id);
  }

  function setSessionCookie(req, res) {
    const id = req.newSessionId || req.meproSessionId;
    if (!id) return;
    res.setHeader("Set-Cookie", `${sessionCookieName()}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  }

  function rotateSession(req, res) {
    const oldId = req.meproSessionId;
    const oldSession = req.meproSession;
    const newId = crypto.randomBytes(24).toString("base64url");
    SESSIONS.set(newId, { ...oldSession, csrf: crypto.randomBytes(24).toString("base64url") });
    if (oldId) SESSIONS.delete(oldId);
    req.meproSessionId = newId;
    req.meproSession = SESSIONS.get(newId);
    req.newSessionId = newId;
    setSessionCookie(req, res);
    return req.meproSession;
  }

  app.use((req, res, next) => {
    req.meproSession = getSession(req);
    if (req.newSessionId) setSessionCookie(req, res);
    next();
  });

  function requireCsrf(req, res, next) {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    const supplied = req.get("x-mepro-csrf");
    if (!supplied || supplied !== req.meproSession.csrf) {
      return res.status(403).json({ error: "Jeton CSRF invalide. Rechargez la page puis réessayez." });
    }
    next();
  }
  app.use(requireCsrf);

  app.get("/api/config", (req, res) => {
    res.json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || "",
      chatgptApiKeySupported: true,
      appOrigin: ORIGIN
    });
  });

  app.get("/api/csrf", (req, res) => {
    res.json({ token: req.meproSession.csrf });
  });

  app.get("/api/session", (req, res) => {
    res.json({
      google: req.meproSession.google ? { name: req.meproSession.google.name, email: req.meproSession.google.email } : null,
      chatgpt: req.meproSession.chatgpt ? { connected: true, connectedAt: req.meproSession.chatgpt.connectedAt } : null
    });
  });

  app.post("/api/auth/google", async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: "Connexion Google non configurée. Ajoutez GOOGLE_CLIENT_ID dans .env." });
    const credential = typeof req.body?.credential === "string" ? req.body.credential : "";
    if (!credential) return res.status(400).json({ error: "Credential Google manquant." });
    try {
      const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
      const payload = ticket.getPayload();
      if (!payload?.sub) throw new Error("Token Google invalide");
      if (!["accounts.google.com", "https://accounts.google.com"].includes(payload.iss)) throw new Error("Issuer Google invalide");
      if (!payload.exp || Number(payload.exp) * 1000 <= Date.now()) throw new Error("Token Google expiré");
      const google = {
        sub: payload.sub,
        name: payload.name || "",
        email: payload.email || ""
      };
      rotateSession(req, res);
      req.meproSession.google = google;
      res.json({ authenticated: true, name: google.name, email: google.email, csrf: req.meproSession.csrf });
    } catch (error) {
      res.status(401).json({ error: "Vérification Google échouée. Reconnectez-vous." });
    }
  });

  app.post("/api/auth/google/disconnect", (req, res) => {
    delete req.meproSession.google;
    res.json({ authenticated: false });
  });

  app.post("/api/auth/chatgpt/connect", async (req, res) => {
    const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    if (apiKey.length < 20 || apiKey.length > 256 || /\s/.test(apiKey)) {
      return res.status(400).json({ error: "Clé API OpenAI invalide ou manquante." });
    }
    const apiUrl = process.env.OPENAI_API_URL || "https://api.openai.com/v1/responses";
    const modelsUrl = apiUrl.replace(/\/responses\/?$/, "/models");
    try {
      const response = await fetch(modelsUrl, {
        headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" }
      });
      if (response.status === 401) return res.status(401).json({ error: "La clé API a été rejetée. Vérifiez la clé créée dans votre compte OpenAI." });
      if (response.status === 403) return res.status(403).json({ error: "Cette clé n’a pas accès aux modèles API. Une souscription ChatGPT ne fournit pas automatiquement cet accès." });
      if (response.status === 429) return res.status(429).json({ error: "Limite ou quota atteint lors de la vérification de la clé." });
      if (!response.ok) return res.status(502).json({ error: "Impossible de vérifier la clé API auprès du fournisseur." });
      rotateSession(req, res);
      req.meproSession.chatgpt = { apiKey, connectedAt: new Date().toISOString() };
      res.json({ connected: true, csrf: req.meproSession.csrf });
    } catch (error) {
      res.status(502).json({ error: "Impossible de joindre le fournisseur API." });
    }
  });

  app.post("/api/auth/chatgpt/disconnect", (req, res) => {
    delete req.meproSession.chatgpt;
    res.json({ connected: false });
  });

  app.post("/api/documents/validate", (req, res) => {
    const { name, type, size } = req.body || {};
    const allowedExt = /\.(pdf|jpe?g|png|txt|csv|md|markdown)$/i;
    if (typeof name !== "string" || !allowedExt.test(name) || !documentMime(name, type)) {
      return res.status(415).json({ error: "Format non pris en charge." });
    }
    if (!Number.isFinite(size) || size <= 0 || size > MAX_DOCUMENT_BYTES) {
      return res.status(413).json({ error: "Fichier vide ou supérieur à 15 Mo." });
    }
    res.json({ valid: true });
  });

  app.post("/api/analyze", async (req, res) => {
    if (!req.meproSession.chatgpt?.apiKey) {
      return res.status(401).json({ error: "Connectez d’abord votre propre clé API OpenAI." });
    }
    const { name, type, size, data, text } = req.body || {};
    const effectiveType = typeof name === "string" ? documentMime(name, type) : null;
    if (!effectiveType || typeof name !== "string" || !/\.(pdf|jpe?g|png|txt|csv|md|markdown)$/i.test(name)) {
      return res.status(415).json({ error: "Format de document non pris en charge." });
    }
    if (!Number.isFinite(size) || size > MAX_DOCUMENT_BYTES) return res.status(413).json({ error: "Document supérieur à 15 Mo." });
    let content;
    if (effectiveType === "text/plain" || effectiveType === "text/csv" || effectiveType === "text/markdown") {
      if (typeof text !== "string" || text.length > 5 * 1024 * 1024) return res.status(400).json({ error: "Texte du document absent ou trop volumineux." });
      content = [{ type: "input_text", text: `Nom: ${path.basename(name)}\n\n${text.slice(0, 500000)}` }];
    } else {
      if (typeof data !== "string" || data.length > MAX_DOCUMENT_BYTES * 1.4) return res.status(400).json({ error: "Contenu du document absent." });
      content = [
        { type: "input_text", text: `Analyse technique du document sélectionné: ${path.basename(name)}. Identifie les conclusions, risques, valeurs, dates, actions et incohérences. Réponds en français.` },
        effectiveType === "application/pdf"
          ? { type: "input_file", filename: path.basename(name), file_data: data.startsWith("data:") ? data : `data:application/pdf;base64,${data}`, detail: "high" }
          : { type: "input_image", image_url: data }
      ];
    }
    const apiUrl = process.env.OPENAI_API_URL || "https://api.openai.com/v1/responses";
    const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          authorization: `Bearer ${req.meproSession.chatgpt.apiKey}`,
          "content-type": "application/json",
          accept: "application/json"
        },
        body: JSON.stringify({
          model,
          input: [{ role: "user", content }]
        })
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) return res.status(401).json({ error: "La connexion ChatGPT a expiré ou n’autorise plus cette requête." });
        if (response.status === 403) return res.status(403).json({ error: "Votre plan ou les autorisations OAuth ne permettent pas cette opération API. Une connexion ChatGPT n’ouvre pas automatiquement un accès API." });
        if (response.status === 429) return res.status(429).json({ error: "Limite ou quota du fournisseur atteint. Réessayez plus tard." });
        return res.status(response.status).json({ error: "Échec du modèle : " + (result.error?.message || "réponse fournisseur non disponible") });
      }
      const textOutput = typeof result.output_text === "string" ? result.output_text :
        (result.output || []).flatMap(item => item.content || []).filter(part => part.type === "output_text").map(part => part.text).filter(Boolean).join("\n");
      if (!textOutput) return res.status(502).json({ error: "Le fournisseur n’a pas produit de réponse analysable." });
      res.json({ analysis: textOutput });
    } catch (error) {
      res.status(502).json({ error: "Impossible de joindre le fournisseur ChatGPT." });
    }
  });

  app.get("/", (req, res) => res.sendFile(path.join(ROOT, "index.html")));
  app.get("/index.html", (req, res) => res.sendFile(path.join(ROOT, "index.html")));
  app.get("/pro6.js", (req, res) => res.sendFile(path.join(ROOT, "pro6.js")));
  app.get("/favicon.svg", (req, res) => res.sendFile(path.join(ROOT, "favicon.svg")));

  app.use((req, res) => res.status(404).json({ error: "Ressource introuvable." }));
  app.use((err, req, res, next) => {
    console.error("HTTP_ERROR", err.code || "UNKNOWN");
    res.status(err.status || 500).json({ error: "Erreur serveur." });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => console.log(`Maintenance Engineering PRO 6.1 listening on ${ORIGIN}`));
}

module.exports = { createApp, MAX_DOCUMENT_BYTES };
