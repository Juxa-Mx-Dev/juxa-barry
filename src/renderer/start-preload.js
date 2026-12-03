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
    open: (url) => ipcRenderer.invoke("start:open", url),
    settings: () => ipcRenderer.invoke("start:settings"),
    webSearch: (query) => ipcRenderer.invoke("start:web-search", query),
    webOverview: (payload) => ipcRenderer.invoke("start:web-overview", payload),
    webAds: (payload) => ipcRenderer.invoke("start:web-ads", payload),
    adEvent: (payload) => ipcRenderer.invoke("start:web-ad-event", payload),
    cuenta: () => ipcRenderer.invoke("start:cuenta"),
    login: () => ipcRenderer.invoke("start:login"),
    onCuenta: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("cuenta:update", listener);
      return () => ipcRenderer.removeListener("cuenta:update", listener);
    },
  });
}
