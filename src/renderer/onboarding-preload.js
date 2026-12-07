/**
 * Puente del Onboarding de primer uso. Sin Node en la página.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("juxyOnboard", {
  state: () => ipcRenderer.invoke("onboarding:state"),
  setEngine: (id) => ipcRenderer.invoke("onboarding:set-engine", String(id || "")),
  complete: () => ipcRenderer.invoke("onboarding:complete"),
  close: () => ipcRenderer.invoke("onboarding:close"),
});
