/**
 * Preload mínimo para la start page local. No expone nada en páginas web:
 * solo en `file://…/start.html`.
 */
const { contextBridge, ipcRenderer } = require("electron");

const esPaginaLocal =
  typeof location !== "undefined" &&
  location.protocol === "file:" &&
  (location.pathname.endsWith("/start.html") || location.pathname.endsWith("/search.html"));

if (esPaginaLocal) {
  contextBridge.exposeInMainWorld("barryStart", {
    search: (texto) => ipcRenderer.invoke("start:search", texto),
    suggest: (texto) => ipcRenderer.invoke("start:suggest", texto),
    open: (url) => ipcRenderer.invoke("start:open", url),
    settings: () => ipcRenderer.invoke("start:settings"),
    recent: () => ipcRenderer.invoke("start:recent"),
    webSearch: (query) => ipcRenderer.invoke("start:web-search", query),
    webOverview: (payload) => ipcRenderer.invoke("start:web-overview", payload),
    ia: (prompt) => ipcRenderer.invoke("start:ia", prompt),
    webAds: (payload) => ipcRenderer.invoke("start:web-ads", payload),
    adEvent: (payload) => ipcRenderer.invoke("start:web-ad-event", payload),
    permitirSitio: (host) => ipcRenderer.invoke("safe:permitir", host),
    safeEstado: () => ipcRenderer.invoke("safe:estado"),
    background: () => ipcRenderer.invoke("start:background"),
    theme: () => ipcRenderer.invoke("start:theme"),
    setTheme: (source) => ipcRenderer.invoke("start:set-theme", source),
    onBackground: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("start:background-update", listener);
      return () => ipcRenderer.removeListener("start:background-update", listener);
    },
    onTheme: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("theme:update", listener);
      return () => ipcRenderer.removeListener("theme:update", listener);
    },
    cuenta: () => ipcRenderer.invoke("start:cuenta"),
    publicidad: () => ipcRenderer.invoke("start:publicidad"),
    login: () => ipcRenderer.invoke("start:login"),
    onCuenta: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("cuenta:update", listener);
      return () => ipcRenderer.removeListener("cuenta:update", listener);
    },
  });
}

// Autoguardado de contraseñas (estilo Chrome/Safari): al enviar un formulario
// con contraseña en una página web, se manda el candidato al proceso main,
// que pregunta por HITL. Solo http(s); nunca en páginas locales.
const esWebReal =
  typeof location !== "undefined" && /^https?:$/.test(location.protocol);
if (esWebReal) {
  document.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const pass = form.querySelector('input[type="password"]');
      if (!pass || !pass.value) return;
      const user = form.querySelector(
        'input[type="email"], input[name*="user" i], input[name*="email" i], input[autocomplete="username"], input[type="text"]',
      );
      ipcRenderer.send("tab:password-candidate", {
        origin: location.origin,
        username: String(user?.value || "").slice(0, 200),
        password: String(pass.value).slice(0, 400),
      });
    },
    true,
  );
}
