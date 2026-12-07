/**
 * Puente seguro del shell Barry. La página web NO tiene acceso a Node.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("barry", {
  tabs: {
    list: () => ipcRenderer.invoke("tabs:list"),
    new: (url) => ipcRenderer.invoke("tabs:new", url),
    close: (id) => ipcRenderer.invoke("tabs:close", id),
    reopen: () => ipcRenderer.invoke("tabs:reopen"),
    mute: (id) => ipcRenderer.invoke("tabs:mute", id),
    duplicate: (id) => ipcRenderer.invoke("tabs:duplicate", id),
    pin: (id) => ipcRenderer.invoke("tabs:pin", id),
    activate: (id) => ipcRenderer.invoke("tabs:activate", id),
    group: (grupo) => ipcRenderer.invoke("tabs:group", grupo),
    reorder: (ids) => ipcRenderer.invoke("tabs:reorder", ids),
    preview: (id, rect) => ipcRenderer.invoke("tabs:preview-show", id, rect),
    previewHide: () => ipcRenderer.invoke("tabs:preview-hide"),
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
  stop: () => ipcRenderer.invoke("stop"),
  onNavState: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("nav:state", listener);
    return () => ipcRenderer.removeListener("nav:state", listener);
  },
  panel: {
    open: (kind) => ipcRenderer.invoke("panel:open", kind),
    close: () => ipcRenderer.invoke("panel:close"),
    data: () => ipcRenderer.invoke("panel:data"),
    onUpdate: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("panel:update", listener);
      return () => ipcRenderer.removeListener("panel:update", listener);
    },
    onOpenRequest: (cb) => {
      const listener = (_event, kind) => cb(kind);
      ipcRenderer.on("panel:open-request", listener);
      return () => ipcRenderer.removeListener("panel:open-request", listener);
    },
  },
  omnibox: {
    setOpen: (abierto) => ipcRenderer.invoke("omnibox:set-open", Boolean(abierto)),
  },
  theme: () => ipcRenderer.invoke("start:theme"),
  setTheme: (source) => ipcRenderer.invoke("start:set-theme", source),
  onTheme: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("theme:update", listener);
    return () => ipcRenderer.removeListener("theme:update", listener);
  },
  cuenta: () => ipcRenderer.invoke("start:cuenta"),
  login: () => ipcRenderer.invoke("start:login"),
  onCuenta: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("cuenta:update", listener);
    return () => ipcRenderer.removeListener("cuenta:update", listener);
  },
  find: (texto, forward) => ipcRenderer.invoke("find:start", texto, forward),
  autofill: {
    list: () => ipcRenderer.invoke("autofill:list"),
    fill: (id) => ipcRenderer.invoke("autofill:fill", id),
  },
  passwords: {
    status: () => ipcRenderer.invoke("passwords:status"),
    list: () => ipcRenderer.invoke("passwords:list"),
    crear: (password) => ipcRenderer.invoke("passwords:crear", password),
    desbloquear: (password) => ipcRenderer.invoke("passwords:desbloquear", password),
    bloquear: () => ipcRenderer.invoke("passwords:bloquear"),
    touch: () => ipcRenderer.invoke("passwords:touch"),
    save: (input) => ipcRenderer.invoke("passwords:save", input),
    remove: (id) => ipcRenderer.invoke("passwords:remove", id),
    hygiene: () => ipcRenderer.invoke("passwords:hygiene"),
    generate: (opciones) => ipcRenderer.invoke("password:generate", opciones),
    totp: (id) => ipcRenderer.invoke("passwords:totp", id),
    hibp: (password) => ipcRenderer.invoke("passwords:hibp", password),
    importCsv: () => ipcRenderer.invoke("passwords:import-csv"),
    exportCsv: (formato) => ipcRenderer.invoke("passwords:export-csv", formato),
    exportEncrypted: () => ipcRenderer.invoke("passwords:export-encrypted"),
    importEncrypted: (password) => ipcRenderer.invoke("passwords:import-encrypted", password),
    migrarLegado: () => ipcRenderer.invoke("passwords:migrar-legado"),
    onLocked: (cb) => {
      const listener = () => cb();
      ipcRenderer.on("passwords:locked", listener);
      return () => ipcRenderer.removeListener("passwords:locked", listener);
    },
  },
  profiles: {
    list: () => ipcRenderer.invoke("profile:list"),
    create: (nombre) => ipcRenderer.invoke("profile:create", nombre),
    set: (id) => ipcRenderer.invoke("profile:set", id),
  },
  pageContext: () => ipcRenderer.invoke("page:context"),
  onAIToken: (cb) => {
    const listener = (_event, token) => cb(token);
    ipcRenderer.on("ai:token", listener);
    return () => ipcRenderer.removeListener("ai:token", listener);
  },
  qr: () => ipcRenderer.invoke("share:qr"),
  onQrOpen: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("qr:open", listener);
    return () => ipcRenderer.removeListener("qr:open", listener);
  },
  onFindOpen: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("find:open", listener);
    return () => ipcRenderer.removeListener("find:open", listener);
  },
  onFind: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("find:result", listener);
    return () => ipcRenderer.removeListener("find:result", listener);
  },
  stopFind: () => ipcRenderer.invoke("find:stop"),
  setZoom: (delta) => ipcRenderer.invoke("zoom:set", delta),
  print: () => ipcRenderer.invoke("page:print"),
  savePage: () => ipcRenderer.invoke("page:save"),
  suggest: (q) => ipcRenderer.invoke("omnibox:suggest", q),
  palette: {
    list: (query) => ipcRenderer.invoke("palette:list", query),
    ejecutar: (id) => ipcRenderer.invoke("palette:ejecutar", id),
  },
  settings: {
    get: () => ipcRenderer.invoke("settings:get"),
    setSearch: (engine) => ipcRenderer.invoke("settings:set-search", engine),
    setCustomSearch: (payload) => ipcRenderer.invoke("settings:set-custom-search", payload),
    setStartBackground: (value) => ipcRenderer.invoke("settings:set-start-background", value),
    setSyncHistory: (value) => ipcRenderer.invoke("settings:set-sync-history", value === true),
    setSponsoredNewTab: (value) => ipcRenderer.invoke("settings:set-sponsored-newtab", value === true),
  },
  cwv: {
    get: () => ipcRenderer.invoke("cwv:get"),
    set: (habilitado) => ipcRenderer.invoke("cwv:set", habilitado === true),
    clear: () => ipcRenderer.invoke("cwv:clear"),
  },
  sync: {
    estado: () => ipcRenderer.invoke("sync:estado"),
    emparejar: (codigo) => ipcRenderer.invoke("sync:emparejar", String(codigo || "")),
    desemparejar: () => ipcRenderer.invoke("sync:desemparejar"),
    ahora: () => ipcRenderer.invoke("sync:ahora"),
    dispositivos: () => ipcRenderer.invoke("sync:dispositivos"),
    generar: () => ipcRenderer.invoke("sync:generar"),
    qr: () => ipcRenderer.invoke("sync:qr"),
  },
  extensions: {
    list: () => ipcRenderer.invoke("extensions:list"),
    installFolder: () => ipcRenderer.invoke("extensions:install-folder"),
    installZip: () => ipcRenderer.invoke("extensions:install-zip"),
    setEnabled: (key, enabled) =>
      ipcRenderer.invoke("extensions:set-enabled", String(key || ""), enabled === true),
    setDeveloperMode: (enabled) =>
      ipcRenderer.invoke("extensions:set-developer-mode", enabled === true),
    remove: (key) => ipcRenderer.invoke("extensions:remove", String(key || "")),
    openFolder: () => ipcRenderer.invoke("extensions:open-folder"),
    openMarketplace: () => ipcRenderer.invoke("extensions:open-marketplace"),
  },
  policy: {
    get: () => ipcRenderer.invoke("policy:get"),
    set: (input) => ipcRenderer.invoke("policy:set", input),
  },
  onPolicyBlocked: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("policy:blocked", listener);
    return () => ipcRenderer.removeListener("policy:blocked", listener);
  },
  startup: {
    get: () => ipcRenderer.invoke("startup:get"),
    set: (habilitado) => ipcRenderer.invoke("startup:set", Boolean(habilitado)),
  },
  updates: {
    status: () => ipcRenderer.invoke("updates:status"),
    check: () => ipcRenderer.invoke("updates:check"),
    download: () => ipcRenderer.invoke("updates:download"),
    install: () => ipcRenderer.invoke("updates:install"),
    onUpdate: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("updates:update", listener);
      return () => ipcRenderer.removeListener("updates:update", listener);
    },
  },
  localFiles: {
    roots: () => ipcRenderer.invoke("localfiles:roots"),
    grant: () => ipcRenderer.invoke("localfiles:grant"),
    revoke: (idOrPath) => ipcRenderer.invoke("localfiles:revoke", idOrPath),
    list: (entrada) => ipcRenderer.invoke("localfiles:list", entrada),
    read: (entrada) => ipcRenderer.invoke("localfiles:read", entrada),
  },
  scheduler: {
    list: () => ipcRenderer.invoke("scheduler:list"),
    add: (entrada) => ipcRenderer.invoke("scheduler:add", entrada),
    cancel: (id) => ipcRenderer.invoke("scheduler:cancel", id),
    onUpdate: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("scheduler:update", listener);
      return () => ipcRenderer.removeListener("scheduler:update", listener);
    },
  },
  pairing: {
    info: () => ipcRenderer.invoke("pairing:info"),
    copy: () => ipcRenderer.invoke("pairing:copy"),
  },
  menu: {
    open: () => ipcRenderer.invoke("menu:open"),
  },
  reader: {
    close: () => ipcRenderer.invoke("reader:close"),
    onShow: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("reader:show", listener);
      return () => ipcRenderer.removeListener("reader:show", listener);
    },
  },
  privacy: {
    clear: () => ipcRenderer.invoke("privacy:clear"),
  },
  history: () => ipcRenderer.invoke("history:list"),
  historySearch: (query) => ipcRenderer.invoke("history:search", query),
  historyClear: () => ipcRenderer.invoke("history:clear"),
  bookmarks: {
    list: () => ipcRenderer.invoke("bookmarks:list"),
    has: (url) => ipcRenderer.invoke("bookmarks:has", url),
    toggle: (input) => ipcRenderer.invoke("bookmarks:toggle", input),
    remove: (url) => ipcRenderer.invoke("bookmarks:remove", url),
  },
  downloads: {
    list: () => ipcRenderer.invoke("downloads:list"),
    open: (id) => ipcRenderer.invoke("downloads:open", String(id || "")),
    show: (id) => ipcRenderer.invoke("downloads:show", String(id || "")),
    cancel: (id) => ipcRenderer.invoke("downloads:cancel", String(id || "")),
    remove: (id) => ipcRenderer.invoke("downloads:remove", String(id || "")),
  },
  permissions: {
    list: () => ipcRenderer.invoke("permissions:list"),
    revoke: (entrada) => ipcRenderer.invoke("permissions:revoke", entrada),
  },
  openExternal: (url) => ipcRenderer.invoke("window:open-external", url),
  info: () => ipcRenderer.invoke("app:info"),
  onDownloads: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("downloads:update", listener);
    return () => ipcRenderer.removeListener("downloads:update", listener);
  },
});
