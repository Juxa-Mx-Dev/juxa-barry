/**
 * Barry by JUXA — scaffold del navegador independiente.
 *
 * Base: Electron + Chromium (WebContentsView). No es un motor propio.
 * Este archivo implementa el mínimo verificable: ventana, tabs, URL bar,
 * atrás/adelante/recargar, historial y descargas vía IPC.
 *
 * Pendiente (fases N1–N6): perfiles JXMail, vault, bridge Native↔Panel/Agent,
 * PDF/media/auth completa, extensiones, firma/notarización y productización.
 */
const { app, BaseWindow, WebContentsView, ipcMain, session, shell } = require("electron");
const path = require("node:path");

const TOOLBAR_HEIGHT = 88;
const PARTITION = "persist:barry";
const SEARCH_URL = "https://barry.juxa.io/search?q="; // endpoint público pendiente

/** @type {BaseWindow | null} */
let win = null;
/** @type {WebContentsView | null} */
let shellView = null;
/** @type {Map<string, {id:string,url:string,title:string,view:WebContentsView}>} */
const tabs = new Map();
let activeId = null;
let seq = 0;
/** @type {"history" | "downloads" | null} */
let panelKind = null;

const history = [];
const downloads = [];

function altoSuperior() {
  return panelKind ? 360 : TOOLBAR_HEIGHT;
}

function esUrlSegura(texto) {
  try {
    const u = new URL(texto);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizarEntrada(texto) {
  const t = String(texto || "").trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(t)) return `https://${t}`;
  return `${SEARCH_URL}${encodeURIComponent(t)}`;
}

function boundsPagina() {
  if (!win) return { x: 0, y: altoSuperior(), width: 0, height: 0 };
  const [width, height] = win.getContentSize();
  const alto = Math.min(altoSuperior(), Math.max(TOOLBAR_HEIGHT, height - 120));
  return {
    x: 0,
    y: alto,
    width,
    height: Math.max(0, height - alto),
  };
}

function actualizarBounds() {
  if (!win || !shellView) return;
  const [width, height] = win.getContentSize();
  const alto = Math.min(altoSuperior(), Math.max(TOOLBAR_HEIGHT, height - 120));
  shellView.setBounds({ x: 0, y: 0, width, height: alto });
  const activa = activeId ? tabs.get(activeId) : null;
  if (activa) activa.view.setBounds(boundsPagina());
}

function enviarPanel() {
  if (!shellView || shellView.webContents.isDestroyed()) return;
  shellView.webContents.send("panel:update", {
    kind: panelKind,
    history: history.slice(0, 100),
    downloads,
  });
}

function enviarTabs() {
  if (!shellView || shellView.webContents.isDestroyed()) return;
  shellView.webContents.send("tabs:update", {
    activeId,
    tabs: [...tabs.values()].map((t) => ({ id: t.id, url: t.url, title: t.title })),
  });
}

function registrarDescargas() {
  const ses = session.fromPartition(PARTITION);
  ses.on("will-download", (_event, item) => {
    const id = `dl_${++seq}`;
    const entrada = {
      id,
      fileName: item.getFilename(),
      url: item.getURL(),
      status: "downloading",
      receivedBytes: 0,
      totalBytes: item.getTotalBytes() || null,
      error: null,
    };
    downloads.unshift(entrada);
    const destino = path.join(app.getPath("downloads"), item.getFilename());
    try {
      item.setSavePath(destino);
    } catch {
      /* el diálogo nativo decide si no se puede fijar */
    }
    item.on("updated", (_e, state) => {
      entrada.receivedBytes = item.getReceivedBytes();
      entrada.totalBytes = item.getTotalBytes() || null;
      if (state === "interrupted") {
        entrada.status = "failed";
        entrada.error = "Descarga interrumpida";
      }
    });
    item.once("done", (_e, state) => {
      entrada.receivedBytes = item.getReceivedBytes();
      if (state === "completed") entrada.status = "completed";
      else if (state === "cancelled") entrada.status = "cancelled";
      else {
        entrada.status = "failed";
        entrada.error = "La descarga no se completó";
      }
      if (shellView && !shellView.webContents.isDestroyed()) {
        shellView.webContents.send("downloads:update", downloads);
      }
      enviarPanel();
    });
    if (shellView && !shellView.webContents.isDestroyed()) {
      shellView.webContents.send("downloads:update", downloads);
    }
    enviarPanel();
  });
}

function crearTab(url = "about:blank") {
  const id = `tab_${++seq}`;
  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  view.webContents.setWindowOpenHandler(({ url: destino }) => {
    if (esUrlSegura(destino)) crearTab(destino);
    return { action: "deny" };
  });

  view.webContents.on("did-navigate", (_e, destino) => {
    const t = tabs.get(id);
    if (!t) return;
    t.url = destino;
    history.unshift({ url: destino, title: t.title, visitedAt: new Date().toISOString() });
    if (history.length > 500) history.length = 500;
    enviarTabs();
    enviarPanel();
  });

  view.webContents.on("page-title-updated", (_e, title) => {
    const t = tabs.get(id);
    if (!t) return;
    t.title = title;
    enviarTabs();
  });

  view.webContents.on("did-fail-load", (_e, code, desc, validatedURL) => {
    const t = tabs.get(id);
    if (!t) return;
    t.title = `Error ${code}: ${desc}`;
    t.url = validatedURL;
    enviarTabs();
  });

  const tab = { id, url, title: "Nueva pestaña", view };
  tabs.set(id, tab);
  if (esUrlSegura(url)) view.webContents.loadURL(url);
  else view.webContents.loadURL("about:blank");
  return tab;
}

function activarTab(id) {
  const tab = tabs.get(id);
  if (!tab || !win) return;
  const anterior = activeId ? tabs.get(activeId) : null;
  if (anterior && anterior.id !== id) win.contentView.removeChildView(anterior.view);
  activeId = id;
  win.contentView.addChildView(tab.view);
  tab.view.setBounds(boundsPagina());
  enviarTabs();
}

function cerrarTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  if (activeId === id) win?.contentView.removeChildView(tab.view);
  tab.view.webContents.close();
  tabs.delete(id);
  if (tabs.size === 0) {
    const nueva = crearTab("about:blank");
    activarTab(nueva.id);
  } else if (activeId === id) {
    activarTab([...tabs.keys()][0]);
  }
  enviarTabs();
}

function crearVentana() {
  win = new BaseWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: "Barry by JUXA",
  });

  shellView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.contentView.addChildView(shellView);
  shellView.webContents.loadFile(path.join(__dirname, "renderer", "index.html"));

  win.on("resize", actualizarBounds);
  win.on("closed", () => {
    win = null;
    shellView = null;
  });

  registrarDescargas();
  const inicial = crearTab("about:blank");
  activarTab(inicial.id);
  actualizarBounds();
}

ipcMain.handle("tabs:list", () => ({
  activeId,
  tabs: [...tabs.values()].map((t) => ({ id: t.id, url: t.url, title: t.title })),
}));

ipcMain.handle("tabs:new", (_e, url = "about:blank") => {
  const tab = crearTab(url);
  activarTab(tab.id);
  return tab.id;
});

ipcMain.handle("tabs:close", (_e, id) => {
  cerrarTab(id);
  return true;
});

ipcMain.handle("tabs:activate", (_e, id) => {
  activarTab(id);
  return true;
});

ipcMain.handle("navigate", (_e, texto) => {
  const url = normalizarEntrada(texto);
  const tab = activeId ? tabs.get(activeId) : null;
  if (!url || !tab) return false;
  tab.url = url;
  tab.view.webContents.loadURL(url);
  enviarTabs();
  return true;
});

ipcMain.handle("back", () => {
  const tab = activeId ? tabs.get(activeId) : null;
  const nav = tab?.view.webContents.navigationHistory;
  if (nav?.canGoBack()) nav.goBack();
  return true;
});

ipcMain.handle("forward", () => {
  const tab = activeId ? tabs.get(activeId) : null;
  const nav = tab?.view.webContents.navigationHistory;
  if (nav?.canGoForward()) nav.goForward();
  return true;
});

ipcMain.handle("reload", () => {
  const tab = activeId ? tabs.get(activeId) : null;
  tab?.view.webContents.reload();
  return true;
});

ipcMain.handle("panel:open", (_e, kind) => {
  panelKind = kind === "downloads" ? "downloads" : "history";
  actualizarBounds();
  enviarPanel();
  return { kind: panelKind, history: history.slice(0, 100), downloads };
});
ipcMain.handle("panel:close", () => {
  panelKind = null;
  actualizarBounds();
  return true;
});
ipcMain.handle("panel:data", () => ({
  kind: panelKind,
  history: history.slice(0, 100),
  downloads,
}));

ipcMain.handle("history:list", () => history.slice(0, 200));
ipcMain.handle("downloads:list", () => downloads);
ipcMain.handle("window:open-external", (_e, url) => {
  if (esUrlSegura(url)) shell.openExternal(url);
  return true;
});
ipcMain.handle("app:info", () => ({
  name: "Barry by JUXA",
  version: app.getVersion(),
  search: "Barry Search",
  searchUrl: SEARCH_URL,
}));

app.whenReady().then(() => {
  crearVentana();
  app.on("activate", () => {
    if (!win) crearVentana();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
