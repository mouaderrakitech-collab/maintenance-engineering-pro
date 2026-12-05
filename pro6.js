(() => {
  const CSS = `
  .doc-grid{display:grid;grid-template-columns:minmax(240px,1fr) minmax(300px,1.3fr);gap:18px}
  .doc-drop{border:2px dashed var(--line);border-radius:6px;padding:22px;text-align:center;min-height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--soft)}
  .doc-drop.drag{border-color:var(--blue);background:var(--tint)}
  .doc-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
  .doc-list{display:grid;gap:8px;max-height:420px;overflow:auto}
  .doc-item{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;border:1px solid var(--line);padding:9px;border-radius:4px}
  .doc-item.selected{border-left:4px solid var(--blue);background:var(--tint)}
  .doc-meta{font-size:12px;color:var(--muted)}
  .doc-preview{min-height:300px;border:1px solid var(--line);padding:12px;overflow:auto}
  .doc-preview img,.doc-preview embed{width:100%;max-height:520px}
  .doc-preview pre{white-space:pre-wrap;overflow-wrap:anywhere}
  .auth-panel{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:12px 0}
  .auth-card{border:1px solid var(--line);border-top:3px solid var(--blue);padding:14px}
  .auth-card button{margin-top:8px}
  @media(max-width:860px){.doc-grid{grid-template-columns:1fr}}
  `;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  let csrfToken = "";
  let config = {};
  let session = {};
  let backendAvailable = false;
  let selectedId = null;
  let dbPromise;

  function effectiveMime(name, suppliedType) {
    const ext = String(name).toLowerCase().split(".").pop();
    const inferred = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", txt: "text/plain", csv: "text/csv", md: "text/markdown", markdown: "text/markdown" }[ext];
    return suppliedType && suppliedType !== "application/octet-stream" ? suppliedType : inferred;
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB indisponible"));
      const request = indexedDB.open("maintenance-pro-documents", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("documents")) db.createObjectStore("documents", { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function dbAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("documents", "readonly");
      const req = tx.objectStore("documents").getAll();
      req.onsuccess = () => resolve(req.result.sort((a, b) => b.createdAt - a.createdAt));
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(doc) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("documents", "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbDelete(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("documents", "readwrite");
      tx.objectStore("documents").delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function api(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (csrfToken && ["POST", "PUT", "PATCH", "DELETE"].includes(options.method || "GET")) headers["x-mepro-csrf"] = csrfToken;
    const response = await fetch(path, Object.assign({}, options, { headers, credentials: "same-origin" }));
    const data = await response.json().catch(() => ({}));
    if (data.csrf) csrfToken = data.csrf;
    if (!response.ok) throw new Error(data.error || `Erreur HTTP ${response.status}`);
    return data;
  }

  async function initServerState() {
    if (window.location.hostname.endsWith(".github.io")) return;
    try {
      config = await api("/api/config");
      csrfToken = (await api("/api/csrf")).token;
      session = await api("/api/session");
      backendAvailable = true;
      if (config.googleClientId) loadGoogleIdentity(config.googleClientId);
      renderAuth();
      showDocumentNotice("Serveur backend connecté.", "hint");
    } catch (error) {
      backendAvailable = false;
      csrfToken = "";
      config = {};
      session = {};
      renderAuth();
      showDocumentNotice("Le serveur nécessaire aux connexions Google et à l’analyse OpenAI est indisponible. Les documents restent stockés localement.", "hint");
    }
  }

  function loadGoogleIdentity(clientId) {
    if (!backendAvailable) return;
    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return;
    }
    const existing = document.querySelector('script[data-mepro-google]');
    if (existing) {
      existing.onload = renderGoogleButton;
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.dataset.meproGoogle = "1";
    script.onload = renderGoogleButton;
    document.head.append(script);
  }

  function renderGoogleButton() {
    if (!backendAvailable || !config.googleClientId || !window.google?.accounts?.id) return;
    const host = document.getElementById("google-signin");
    if (!host) return;
    host.innerHTML = "";
    window.google.accounts.id.initialize({
      client_id: config.googleClientId,
      callback: async ({ credential }) => {
        try {
          const result = await api("/api/auth/google", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential }) });
          session.google = { name: result.name, email: result.email };
          renderAuth();
          if (window.showDocumentNotice) showDocumentNotice("Compte Google connecté.", "hint");
        } catch (error) {
          if (window.showDocumentNotice) showDocumentNotice(error.message, "error");
        }
      }
    });
    window.google.accounts.id.renderButton(host, { theme: "outline", size: "large", text: "signin_with", shape: "rectangular" });
  }

  async function disconnectGoogle() {
    if (!backendAvailable) return showDocumentNotice("La connexion Google nécessite le serveur backend.", "error");
    try {
      await api("/api/auth/google/disconnect", { method: "POST" });
      session.google = null;
      renderAuth();
    } catch (error) {
      showDocumentNotice(error.message, "error");
    }
  }

  async function disconnectChatgpt() {
    if (!backendAvailable) return showDocumentNotice("La connexion OpenAI nécessite le serveur backend.", "error");
    try {
      await api("/api/auth/chatgpt/disconnect", { method: "POST" });
      session.chatgpt = null;
      renderAuth();
    } catch (error) {
      showDocumentNotice(error.message, "error");
    }
  }

  async function connectChatgpt() {
    if (!backendAvailable) return showDocumentNotice("La connexion OpenAI nécessite le serveur backend. Votre clé API n’a pas été envoyée.", "error");
    const input = document.getElementById("chatgpt-api-key");
    const apiKey = input?.value || "";
    if (!apiKey.trim()) return showDocumentNotice("Saisissez une clé API OpenAI appartenant à votre compte API.", "error");
    try {
      const result = await api("/api/auth/chatgpt/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: apiKey.trim() })
      });
      session.chatgpt = { connected: true };
      input.value = "";
      renderAuth();
      showDocumentNotice("Clé API vérifiée et connectée pour cette session locale.", "hint");
    } catch (error) {
      showDocumentNotice(error.message, "error");
    }
  }

  function renderAuth() {
    const google = document.getElementById("google-auth");
    const chatgpt = document.getElementById("chatgpt-auth");
    if (google) {
      google.innerHTML = !backendAvailable
        ? `<strong>Connexion Google indisponible</strong><p>Cette version GitHub Pages n’a pas de serveur backend.</p>`
        : session.google
        ? `<strong>Google connecté</strong><p>${escapeHtml(session.google.name || "")}<br><small>${escapeHtml(session.google.email || "")}</small></p><button onclick="MEPRO.disconnectGoogle()">Déconnecter Google</button>`
        : `<strong>Compte Google</strong><p>Connexion vérifiée côté serveur avec Google Identity Services.</p><div id="google-signin"></div>${config.googleClientId ? "" : '<small>Configuration GOOGLE_CLIENT_ID requise.</small>'}`;
      if (backendAvailable && !session.google) renderGoogleButton();
    }
    if (chatgpt) {
      chatgpt.innerHTML = !backendAvailable
        ? `<strong>Analyse OpenAI indisponible</strong><p>La connexion de compte et l’analyse nécessitent le serveur backend. Aucun champ de clé API n’est proposé sur GitHub Pages.</p>`
        : session.chatgpt
        ? `<strong>ChatGPT connecté</strong><p><small>Connexion enregistrée sur cette session locale.</small></p><button onclick="MEPRO.disconnectChatgpt()">Déconnecter ChatGPT</button>`
        : `<strong>Clé API OpenAI personnelle</strong><p>Une souscription ChatGPT ne fournit pas automatiquement l’accès API. Saisissez ici une clé API créée pour votre propre compte OpenAI/API. Elle reste sur le serveur de cette session, jamais dans les fichiers publics.</p><label>Clé API personnelle<input id="chatgpt-api-key" type="password" autocomplete="off"></label><button onclick="MEPRO.connectChatgpt()">Vérifier et connecter</button>`;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function showDocumentNotice(message, kind = "hint") {
    const host = document.getElementById("doc-notice");
    if (host) host.innerHTML = `<p class="${kind}">${escapeHtml(message)}</p>`;
  }

  async function validateAndStore(file) {
    if (!(file instanceof Blob)) return;
    if (file.size > 15 * 1024 * 1024) return showDocumentNotice("Fichier supérieur à 15 Mo.", "error");
    try {
      if (backendAvailable) {
        await api("/api/documents/validate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: file.name, type: file.type, size: file.size })
        });
      } else {
        const ext = file.name.toLowerCase().split(".").pop();
        const expected = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", txt: "text/plain", csv: "text/csv", md: "text/markdown", markdown: "text/markdown" }[ext];
        const supplied = file.type;
        const accepted = !supplied || supplied === "application/octet-stream" || supplied === expected ||
          (["md", "markdown"].includes(ext) && supplied === "text/x-markdown") ||
          (["jpg", "jpeg"].includes(ext) && supplied === "image/pjpeg");
        if (!expected || !accepted) return showDocumentNotice("Type de fichier non pris en charge.", "error");
      }
      const doc = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, name: file.name, type: effectiveMime(file.name, file.type), size: file.size, blob: file, createdAt: Date.now() };
      await dbPut(doc);
      selectedId = doc.id;
      showDocumentNotice("Document enregistré localement dans IndexedDB. Aucun envoi réseau.", "hint");
      await renderDocumentLibrary();
      await previewDocument(doc.id);
    } catch (error) {
      showDocumentNotice(error.message, "error");
    }
  }

  async function handleFiles(files) {
    for (const file of Array.from(files || [])) await validateAndStore(file);
  }

  async function deleteDocument(id) {
    if (!confirm("Supprimer ce document localement ?")) return;
    await dbDelete(id);
    if (selectedId === id) selectedId = null;
    await renderDocumentLibrary();
  }

  async function previewDocument(id) {
    selectedId = id;
    const docs = await dbAll();
    const doc = docs.find(item => item.id === id);
    if (!doc) return;
    const preview = document.getElementById("doc-preview");
    const url = URL.createObjectURL(doc.blob);
    if (doc.type.startsWith("image/")) preview.innerHTML = `<img alt="${escapeHtml(doc.name)}" src="${url}">`;
    else if (doc.type === "application/pdf") preview.innerHTML = `<embed src="${url}" type="application/pdf" height="520">`;
    else {
      const text = await doc.blob.text();
      preview.innerHTML = `<pre>${escapeHtml(text.slice(0, 250000))}</pre>`;
      URL.revokeObjectURL(url);
    }
    await renderDocumentLibrary();
  }

  async function analyzeSelected() {
    if (!backendAvailable) return showDocumentNotice("L’analyse nécessite le serveur backend. Votre document reste stocké localement.", "error");
    if (!selectedId) return showDocumentNotice("Sélectionnez d’abord un document.", "error");
    const docs = await dbAll();
    const doc = docs.find(item => item.id === selectedId);
    if (!doc) return showDocumentNotice("Document introuvable.", "error");
    const button = document.getElementId ? document.getElementId("analyze-doc") : null;
    showDocumentNotice("Analyse demandée explicitement…", "hint");
    try {
      let payload = { name: doc.name, type: doc.type, size: doc.size };
      if (/^(text\/plain|text\/csv|text\/markdown|text\/x-markdown)$/.test(doc.type)) {
        payload.text = await doc.blob.text();
      } else {
        payload.data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(doc.blob);
        });
      }
      const result = await api("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      document.getElementById("analysis-output").innerHTML = `<h3>Résultat de l’analyse</h3><pre>${escapeHtml(result.analysis)}</pre>`;
      showDocumentNotice("Analyse reçue du modèle.", "hint");
    } catch (error) {
      showDocumentNotice(error.message, "error");
      document.getElementById("analysis-output").innerHTML = "";
    }
  }

  async function renderDocumentLibrary() {
    const list = document.getElementById("doc-list");
    if (!list) return;
    let docs = [];
    try { docs = await dbAll(); } catch (error) { showDocumentNotice(error.message, "error"); }
    list.innerHTML = docs.length ? docs.map(doc => `
      <div class="doc-item ${selectedId === doc.id ? "selected" : ""}">
        <input type="radio" name="selected-document" data-doc-id="${escapeHtml(doc.id)}" ${selectedId === doc.id ? "checked" : ""} aria-label="Sélectionner ${escapeHtml(doc.name)}">
        <div><strong>${escapeHtml(doc.name)}</strong><div class="doc-meta">${escapeHtml(doc.type)} · ${Math.ceil(doc.size / 1024)} Ko</div></div>
        <button class="mini" data-delete-id="${escapeHtml(doc.id)}">Supprimer</button>
      </div>`).join("") : '<p><small>Aucun document enregistré.</small></p>';
    list.querySelectorAll("input[data-doc-id]").forEach(input => {
      input.addEventListener("change", () => previewDocument(input.dataset.docId));
    });
    list.querySelectorAll("button[data-delete-id]").forEach(button => {
      button.addEventListener("click", () => deleteDocument(button.dataset.deleteId));
    });
  }

  function documentsMarkup() {
    return `
      <h2>Documents &amp; Scan</h2>
      <div class="auth-panel">
        <article id="google-auth" class="auth-card"></article>
        <article id="chatgpt-auth" class="auth-card"></article>
      </div>
      <div id="doc-notice"></div>
      <div class="doc-grid">
        <section>
          <div id="doc-drop" class="doc-drop" tabindex="0">
            <strong>Glissez-déposez vos documents ici</strong>
            <small>PDF, JPG, PNG, TXT, CSV, Markdown · 15 Mo maximum</small>
            <div class="doc-toolbar">
              <button type="button" onclick="document.getElementById('doc-file').click()">Choisir des fichiers</button>
              <button type="button" onclick="document.getElementById('doc-camera').click()">Prendre une photo</button>
            </div>
          </div>
          <input id="doc-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.txt,.csv,.md,.markdown,application/pdf,image/jpeg,image/png,text/plain,text/csv,text/markdown" multiple hidden>
          <input id="doc-camera" type="file" accept="image/jpeg,image/png" capture="environment" hidden>
          <h3>Bibliothèque locale</h3>
          <div id="doc-list" class="doc-list"></div>
        </section>
        <section>
          <div class="doc-toolbar"><button id="analyze-doc" onclick="MEPRO.analyzeSelected()">Analyser avec ChatGPT</button></div>
          <div id="analysis-output"></div>
          <h3>Aperçu du document sélectionné</h3>
          <div id="doc-preview" class="doc-preview"><small>Le document sélectionné apparaît ici.</small></div>
        </section>
      </div>`;
  }

  function installDocumentsView() {
    if ((document.querySelector("#main h2")?.textContent || "").trim() !== "Documents & Scan") return;
    const section = document.querySelector("#main section");
    if (!section) return;
    section.innerHTML = documentsMarkup();
    const result = document.getElementById("result");
    if (result) result.innerHTML = "";
    renderAuth();
    renderDocumentLibrary();
    if (!backendAvailable) showDocumentNotice("Mode GitHub Pages : les documents sont stockés localement dans IndexedDB. Les connexions et l’analyse nécessitent le serveur backend.", "hint");
    const drop = document.getElementById("doc-drop");
    const file = document.getElementById("doc-file");
    const camera = document.getElementById("doc-camera");
    file.onchange = () => handleFiles(file.files);
    camera.onchange = () => handleFiles(camera.files);
    drop.ondragover = event => { event.preventDefault(); drop.classList.add("drag"); };
    drop.ondragleave = () => drop.classList.remove("drag");
    drop.ondrop = event => { event.preventDefault(); drop.classList.remove("drag"); handleFiles(event.dataTransfer.files); };
  }

  window.MEPRO = {
    disconnectGoogle,
    disconnectChatgpt,
    connectChatgpt,
    preview: previewDocument,
    deleteDocument,
    analyzeSelected,
    handleFiles
  };

  const originalRender = window.render;
  window.render = function () {
    const result = originalRender ? originalRender() : undefined;
    installDocumentsView();
    return result;
  };

  initServerState();
  if (window.location.search.includes("chatgpt=connected")) {
    window.history.replaceState({}, "", window.location.pathname);
  }
})();
