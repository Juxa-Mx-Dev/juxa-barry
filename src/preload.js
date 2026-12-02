/**
 * Puente seguro del shell Barry. La página web NO tiene acceso a Node.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("barry", {
  tabs: {
    list: () => ipcRenderer.invoke("tabs:list"),
    new: (url) => ipcRenderer.invoke("tabs:new", url),
    close: (id) => ipcRenderer.invoke("tabs:close", id),
    activate: (id) => ipcRenderer.invoke("tabs:activate", id),
    onUpdate: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("tabs:update", listener);
      return () => ipcRenderer.removeListener("tabs:update", listener);
    },
  },
  navigate: (texto) => ipcRenderer.invoke("navigate", texto),
  back: () => ipcRenderer.invoke("back"),
  forward: () => ipcRenderer.invoke("forward"),
  reload: () => ipcRenderer.invoke("reload"),
  history: () => ipcRenderer.invoke("history:list"),
  downloads: () => ipcRenderer.invoke("downloads:list"),
  openExternal: (url) => ipcRenderer.invoke("window:open-external", url),
  info: () => ipcRenderer.invoke("app:info"),
  onDownloads: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("downloads:update", listener);
    return () => ipcRenderer.removeListener("downloads:update", listener);
  },
});
