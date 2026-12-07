/**
 * Puente del Marketplace nativo. Sin Node en la página.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("juxyMarket", {
  data: () => ipcRenderer.invoke("marketplace:data"),
  installFolder: () => ipcRenderer.invoke("marketplace:install-folder"),
  installZip: () => ipcRenderer.invoke("marketplace:install-zip"),
  installCatalog: (id) => ipcRenderer.invoke("marketplace:install-catalog", String(id || "")),
  installBundled: (slug) => ipcRenderer.invoke("marketplace:install-bundled", String(slug || "")),
  setEnabled: (key, enabled) => ipcRenderer.invoke("marketplace:set-enabled", String(key || ""), enabled === true),
  remove: (key) => ipcRenderer.invoke("marketplace:remove", String(key || "")),
  openFolder: () => ipcRenderer.invoke("marketplace:open-folder"),
  openSettings: () => ipcRenderer.invoke("marketplace:open-settings"),
  close: () => ipcRenderer.invoke("marketplace:close"),
});
