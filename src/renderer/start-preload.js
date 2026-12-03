/**
 * Preload mínimo para la start page local. No expone nada en páginas web:
 * solo en `file://…/start.html`.
 */
const { contextBridge, ipcRenderer } = require("electron");

const esStart =
  typeof location !== "undefined" &&
  location.protocol === "file:" &&
  location.pathname.endsWith("/start.html");

if (esStart) {
  contextBridge.exposeInMainWorld("barryStart", {
    search: (texto) => ipcRenderer.invoke("start:search", texto),
    open: (url) => ipcRenderer.invoke("start:open", url),
    settings: () => ipcRenderer.invoke("start:settings"),
  });
}
