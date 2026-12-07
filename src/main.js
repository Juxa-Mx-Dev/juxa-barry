/**
 * Juxy by JUXA — scaffold del navegador independiente.
 *
 * Base: Electron + Chromium (WebContentsView). No es un motor propio.
 * Este archivo implementa el mínimo verificable: ventana, tabs, URL bar,
 * atrás/adelante/recargar, historial y descargas vía IPC.
 *
 * Pendiente (fases N1–N6): perfiles JXMail, vault, bridge Native↔Panel/Agent,
 * PDF/media/auth completa, extensiones, firma/notarización y productización.
 */
const {
  app,
  BaseWindow,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  session,
  screen,
  shell,
  Menu,
  Tray,
  Notification,
  globalShortcut,
  dialog,
  nativeImage,
  nativeTheme,
  clipboard,
  safeStorage
} = require("electron");
// Nombre de producto antes de menús/ventanas: nunca "Electron".
app.setName("Juxy by JUXA");

// Directorio de datos aislado (E2E/portable/Windows-Linux): si se define
// BARRY_USER_DATA_DIR, la sesión, bounds, historial y stores viven ahí en vez
// del perfil del usuario. Debe ir antes de cualquier app.getPath("userData").
if (process.env.BARRY_USER_DATA_DIR) {
  app.setPath("userData", process.env.BARRY_USER_DATA_DIR);
}

// ── Contexto por ventana ────────────────────────────────────────────────────
// El estado de navegación (ventana, shell, tabs, paneles) vive por ventana.
// AsyncLocalStorage conserva el contexto correcto a través de awaits; los
// handlers IPC se enrutan por event.sender y los menús caen en la ventana
// enfocada. Así una segunda ventana no comparte tabs ni paneles.
const { AsyncLocalStorage } = require("node:async_hooks");
const alsContexto = new AsyncLocalStorage();
const contextosVentana = new Set();
const sendersContexto = new Map();
let contextoFoco = null;
let contextoMenu = null;
let contextoPrincipal = null;
function crearContextoVentana() {
  return {
    win: null,
    shellView: null,
    tabs: new Map(),
    activeId: null,
    panelKind: null,
    omniboxAbierto: false,
    closedTabs: [],
    splitViewId: null,
    webPanelView: null,
    principal: false
  };
}
const contextoRespaldo = crearContextoVentana();
function contextoActual() {
  const almacenado = alsContexto.getStore();
  if (almacenado) return almacenado;
  // Menús y atajos globales: manda una ventana principal enfocada. Las
  // auxiliares (incógnito) no tienen menú de tabs; no deben capturar comandos.
  for (const ctx of contextosVentana) {
    if (!ctx.auxiliar && ctx.win && !ctx.win.isDestroyed() && typeof ctx.win.isFocused === "function" && ctx.win.isFocused()) return ctx;
  }
  return contextoMenu || contextoFoco || contextoPrincipal || contextoRespaldo;
}
function contextoDeSender(sender) {
  if (!sender) return null;
  return sendersContexto.get(sender.id) || null;
}
function enContexto(ctx, fn) {
  return (...args) => alsContexto.run(ctx, () => fn(...args));
}
function registrarSenderContexto(webContents, ctx) {
  if (!webContents || webContents.isDestroyed()) return;
  sendersContexto.set(webContents.id, ctx);
  webContents.once("destroyed", () => sendersContexto.delete(webContents.id));
}
const ipcHandleBase = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (canal, fn) => ipcHandleBase(canal, (evento, ...args) => {
  const ctx = contextoDeSender(evento?.sender) || contextoFoco || contextoPrincipal || contextoRespaldo;
  return alsContexto.run(ctx, () => fn(evento, ...args));
});
const ipcOnBase = ipcMain.on.bind(ipcMain);
ipcMain.on = (canal, fn) => ipcOnBase(canal, (evento, ...args) => {
  const ctx = contextoDeSender(evento?.sender) || contextoFoco || contextoPrincipal || contextoRespaldo;
  return alsContexto.run(ctx, () => fn(evento, ...args));
});
const QRCode = require("qrcode");
const { ProfileStore } = require("./profile-store");
const { cargarPoliticaUrl, evaluarUrl } = require("./url-policy");
const { PasswordVault, LOCK_MS_DEFECTO } = require("./password-vault");
const { importarCSV } = require("./csv-vault");
const { consultarHIBP } = require("./hibp");
const { destinoDeepLink } = require("./deep-link");
const { SafeBrowsing } = require("./safe-browsing");
const { generarPassword, generarPassphrase, fuerza } = require("./password-generator");
let safeBrowsing = null;
let profileStore = null;
let politicaUrlCache = null;
function politicaUrlActiva() {
  if (politicaUrlCache) return politicaUrlCache;
  politicaUrlCache = cargarPoliticaUrl(process.env, () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "barry-policy.json"), "utf8"));
    } catch {
      return null;
    }
  });
  return politicaUrlCache;
}
let passwordStore = null;
let bloqueoBovedaTimer = null;

function avisarBovedaBloqueada() {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  __ctx.shellView.webContents.send("passwords:locked");
}

function bloquearBovedaAhora() {
  if (bloqueoBovedaTimer) {
    clearTimeout(bloqueoBovedaTimer);
    bloqueoBovedaTimer = null;
  }
  const estabaDesbloqueada = passwordStore?.estaDesbloqueada?.() === true;
  passwordStore?.bloquear?.();
  if (estabaDesbloqueada) avisarBovedaBloqueada();
}

function programarBloqueoBoveda() {
  if (bloqueoBovedaTimer) {
    clearTimeout(bloqueoBovedaTimer);
    bloqueoBovedaTimer = null;
  }
  if (!passwordStore?.estaDesbloqueada?.()) return;
  const restante = passwordStore.msHastaBloqueo();
  if (restante <= 0) {
    bloquearBovedaAhora();
    return;
  }
  bloqueoBovedaTimer = setTimeout(() => {
    bloqueoBovedaTimer = null;
    if (!passwordStore?.estaDesbloqueada?.()) return;
    if (passwordStore.msHastaBloqueo() <= 0) bloquearBovedaAhora();else
    programarBloqueoBoveda();
  }, restante + 50);
  bloqueoBovedaTimer.unref?.();
}

function tocarBoveda() {
  if (passwordStore?.touch?.() === true) programarBloqueoBoveda();
}

const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { HistoryStore } = require("./history-store");
const { SettingsStore } = require("./settings-store");
const { rankearResultados } = require("./search-ranking");
const {
  fuentesParaOverview,
  construirMensajesOverview,
  limpiarOverview,
  citasUsadas,
  esPendiente
} = require("./search-overview");
const { BookmarksStore } = require("./bookmarks-store");
const { NotesStore } = require("./notes-store");
const { NamedSessionsStore } = require("./named-sessions-store");
const { MediaHistoryStore } = require("./media-history-store");
const { WorkspacesStore } = require("./workspaces-store");
const { limiteVpn } = require("./vpn-tier");
const { permiteDescargaVideo } = require("./multimedia-policy");
const { accionDeGesto } = require("./mouse-gestures");
const { ACCIONES, filtrarAcciones } = require("./command-palette");
const EXTENSIONS_URL = process.env.EXTENSIONS_URL || "https://juxa-extensions-staging-571188952452.us-central1.run.app/api/v1";
// Llave pública Ed25519 (PEM) para verificar extensiones del catálogo. No
// existe llave de publicación todavía: sin ella no se ofrece la instalación
// remota (fail-closed). No se genera ni se inventa aquí.
const JUXY_EXTENSIONS_PUBLIC_KEY = process.env.JUXY_EXTENSIONS_PUBLIC_KEY || "";
let extensionesCache = [];
async function cargarExtensiones() {
  try {
    const r = await fetch(`${EXTENSIONS_URL}/extensions`, { signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    extensionesCache = (j.extensions || []).map((e) => ({ id: `ext:${e.id}`, label: e.nombre, keywords: e.descripcion || "" }));
  } catch {extensionesCache = [];}
}
async function ejecutarExtension(extId) {
  try {
    const r = await fetch(`${EXTENSIONS_URL}/extensions/${extId}/exec`, { method: "POST", signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    const a = j.accion;
    if (!a) return;
    if (a.accion === "open") void abrirEnTab(a.payload);else
    if (a.accion === "search") void abrirEnTab(`${BARRY_SEARCH_URL}/search/?q=${encodeURIComponent(a.payload)}`);else
    if (a.accion === "comando") ejecutarAccion(a.payload);
  } catch {/* sin red */}
}

const { cssTabsVerticales } = require("./layout-tabs");
const { cssDensidad } = require("./ui-density");
const { boundsSplitDoble } = require("./split-view");
const { boundsPanelLateral } = require("./web-panel");
const { UpdateManager, feedDesdeEnv } = require("./update-manager");
const { LocalFilesStore } = require("./local-files");
const { SchedulerStore } = require("./scheduler");
const { DevicePairingStore } = require("./device-pairing");
const { crearSyncManager } = require("./sync-manager");
const { debeMostrarPatrocinado } = require("./sponsored-start");
const { ExtensionStore } = require("./extensions/store");
const { ExtensionInstaller, ExtensionError } = require("./extensions/installer");
const { crearInstaladorRemoto } = require("./extensions/remote");
const { seleccionarParaUrl } = require("./extensions/runtime");
const { describirPermiso } = require("./extensions/permisos");
const { listarBundled } = require("./extensions/bundled");
const { indiceTab } = require("./tab-shortcuts");
const {
  normalizar: normalizarSesion,
  serializarVentanas,
  normalizarVentanas,
} = require("./tab-session");
const { evaluarSubrecurso: evaluarSubrecursoAd } = require("./adblock");
const { cabecerasFiltradas } = require("./anti-fingerprint");
const { cssOcultarCookies } = require("./cookie-banners");
const { cssDarkForzado } = require("./dark-mode-sites");
const { extraerArticulo: extraerArticuloLector } = require("./reader-mode");
const { CWVStore, parsearMuestra: parsearMuestraCwv, origenDeUrl: origenCwv, MEDICION_SRC: MEDICION_CWV } = require("./cwv");
const { PermissionsStore, normalizarOrigen, nombrePermiso, PERMISOS } = require("./permissions-store");

const TOOLBAR_HEIGHT = 88;
const SUGGEST_HEIGHT = 320;
let PARTITION = "persist:barry";
const START_URL = pathToFileURL(path.join(__dirname, "renderer", "start.html")).href;
const ERROR_URL = pathToFileURL(path.join(__dirname, "renderer", "error.html")).href;
// Paridad con la web: los resultados viven en la página web avanzada.
const SEARCH_PAGE_URL = `${(process.env.BARRY_SEARCH_URL || "https://barry.juxa.io").replace(/\/+$/, "")}/search/`;
const BLOCKED_URL = pathToFileURL(path.join(__dirname, "renderer", "blocked.html")).href;
// BARRY Search es propia: el navegador no busca en Google/Bing/DuckDuckGo.
// El BFF del harness exige la sesión del panel o esta llave S2S para Native.
const BARRY_SEARCH_URL = (process.env.BARRY_SEARCH_URL || "https://barry.juxa.io").replace(/\/+$/, "");
const BARRY_SEARCH_KEY = process.env.BARRY_SEARCH_KEY || "";
// Fallback directo al motor (JUXA Search) para desarrollo sin el BFF:
// la llave vive solo en el proceso main, nunca en el renderer.
const DEEPSEEK_BASE_URL = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || "";
// JUXA ADS: serving real, separado de la respuesta; solo free con consentimiento.
const BARRY_ADS_URL = (process.env.BARRY_ADS_URL || "https://juxa-ads-staging-571188952452.us-central1.run.app").replace(/\/+$/, "");
const BARRY_ADS_TENANT = process.env.BARRY_ADS_TENANT || "barry-native";
const adsCache = new Map();
const ADS_TTL_MS = 60_000;
const busquedasCache = new Map();
const BUSQUEDA_TTL_MS = 60_000;
const overviewsCache = new Map();
const OVERVIEW_TTL_MS = 5 * 60_000;
const OVERVIEW_TIMEOUT_MS = 45_000;
// Alias opaco JX-1: el id real del motor nunca se muestra en la UI.
const OVERVIEW_MODEL = process.env.BARRY_OVERVIEW_MODEL || "deepseek-flash";
const fs = require("node:fs");
const SESION_PATH = () => path.join(app.getPath("userData"), "session-restore.json");
const JXMAIL_URL = process.env.BARRY_JXMAIL_URL || "https://jxmail-web-staging-an44q7h2fq-uc.a.run.app";
const JXMAIL_ME = `${JXMAIL_URL}/api/me`;
const HARNESS_URL = process.env.BARRY_HARNESS_URL || "https://juxa-harness-staging-an44q7h2fq-uc.a.run.app";
const MOTORES_DEFECTO = Object.freeze({
  barry: "",
  google: "https://www.google.com/search?q=",
  bing: "https://www.bing.com/search?q=",
  brave: "https://search.brave.com/search?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
  startpage: "https://www.startpage.com/sp/search?query=",
  ecosia: "https://www.ecosia.org/search?q=",
  qwant: "https://www.qwant.com/?q=",
  yahoo: "https://search.yahoo.com/search?p="
});
let SEARCH_ENGINES = { ...MOTORES_DEFECTO };
let customSearch = null;
let searchEngine = "barry";
let searchTemplate = "";

function motorPersonalizadoValido(nombre, plantilla) {
  const name = String(nombre || "").trim().slice(0, 40) || "Personalizado";
  const template = String(plantilla || "").trim().replace(/%s/g, "{query}");
  if (!/^https:\/\//i.test(template) || !template.includes("{query}") || template.length > 500) return null;
  return { name, template };
}

/** @type {BaseWindow | null} */

let marketplaceWin = null;
let onboardingWin = null;
const ventanasAuxiliares = new Set();
const vistasPrivadas = new Set();
/** @type {WebContentsView | null} */




let seq = 0;
/** @type {"history" | "downloads" | "settings" | "favorites" | null} */




// Cuenta JXMail real (SSO JUXA Login → cookie de sesión en la partición Juxy).
let cuentaJxmail = null;

let historyStore = null;
let settingsStore = null;
let bookmarksStore = null;
let notesStore = null;
let namedSessionsStore = null;
let mediaHistoryStore = null;
let workspacesStore = null;
let localFilesStore = null;
let schedulerStore = null;
let schedulerTimer = null;
let devicePairingStore = null;
let syncManager = null;
let syncTimer = null;
let extensionStore = null;
let extensionInstaller = null;
let extensionWorldSeq = 0;
let permissionsStore = null;
const extensionErrors = new Map();
let updateManager = null;
let cwvStore = null;
const downloads = [];
const downloadItems = new Map();

const HOTKEY_MOSTRAR = "CommandOrControl+Shift+J";
const IDENTITY_DIR = path.join(__dirname, "..", "assets", "identity");
const ES_MAC = process.platform === "darwin";
const ES_WIN = process.platform === "win32";
/** @type {Tray | null} */
let tray = null;
let saliendo = false;
/** @type {{action: "open" | "search", url?: string, query?: string} | null} */
let deepLinkPendiente = null;
const notificacionesActivas = new Set();

/** Icono oficial desde assets/identity (app, dock y bandeja). */
function iconoJuxy(tamano = 512) {
  try {
    for (const nombre of [`barry-icon-${tamano}.png`, "barry-icon-512.png"]) {
      const icono = nativeImage.createFromPath(path.join(IDENTITY_DIR, nombre));
      if (!icono.isEmpty()) return icono;
    }
  } catch {

    /* icono best-effort */}
  return nativeImage.createEmpty();
}

function recorte(texto, max = 160) {
  const limpio = String(texto || "").replace(/\s+/g, " ").trim();
  if (limpio.length <= max) return limpio;
  return `${limpio.slice(0, Math.max(0, max - 1))}…`;
}

/** Una sola notificación por evento completado, nunca por token. */
function notificar(titulo, cuerpo, alHacerClic, extra = null) {
  try {
    if (!Notification.isSupported()) return null;
    const opciones = { title: String(titulo || "Juxy by JUXA"), body: recorte(cuerpo, 180) };
    const icono = iconoJuxy(256);
    if (!icono.isEmpty()) opciones.icon = icono;
    // Acciones nativas solo existen en macOS; en el resto el clic es la acción.
    const acciones = Array.isArray(extra?.actions) ? extra.actions : [];
    if (ES_MAC && acciones.length > 0) opciones.actions = acciones;
    const aviso = new Notification(opciones);
    notificacionesActivas.add(aviso);
    const limpiar = () => notificacionesActivas.delete(aviso);
    aviso.on("close", limpiar);
    aviso.on("click", () => {
      limpiar();
      try {
        alHacerClic?.();
      } catch {

        /* notificación best-effort */}
    });
    aviso.on("action", () => {
      limpiar();
      try {
        extra?.onAction?.();
      } catch {

        /* notificación best-effort */}
    });
    aviso.show();
    return aviso;
  } catch {
    return null;
  }
}

function avisarRespuestaIA(resultado) {
  if (resultado?.ok !== true) return;
  notificar(
    "Juxy terminó la respuesta",
    recorte(resultado.answer, 160) || "Tu respuesta está lista.",
    () => mostrarVentana()
  );
}

function mostrarVentana() {const __ctx = contextoActual();
  if (!app.isReady() || !profileStore) return;
  if (!__ctx.win || __ctx.win.isDestroyed()) {
    crearVentanaPrincipal({ primera: !contextoPrincipal || !contextoPrincipal.win });
    return;
  }
  if (__ctx.win.isMinimized()) __ctx.win.restore();
  __ctx.win.show();
  __ctx.win.focus();
}

function ocultarVentana() {const __ctx = contextoActual();
  if (__ctx.win && !__ctx.win.isDestroyed()) __ctx.win.hide();
}

function alternarVentana() {const __ctx = contextoActual();
  if (__ctx.win && !__ctx.win.isDestroyed() && __ctx.win.isVisible() && __ctx.win.isFocused()) ocultarVentana();else
  mostrarVentana();
}

function crearTray() {
  if (tray) return tray;
  let icono = iconoJuxy(ES_MAC ? 64 : 32);
  if (ES_MAC && !icono.isEmpty()) icono = icono.resize({ width: 18, height: 18 });
  try {
    tray = new Tray(icono);
  } catch {
    tray = null;
    return null;
  }
  tray.setToolTip("Juxy by JUXA");
  tray.setContextMenu(
    Menu.buildFromTemplate([
    { label: "Mostrar Juxy", click: () => mostrarVentana() },
    { label: "Ocultar", click: () => ocultarVentana() },
    { type: "separator" },
    {
      label: "Nueva pestaña",
      click: () => {
        mostrarVentana();
        abrirEnTab(START_URL);
      }
    },
    {
      label: "Incógnito",
      click: () => {
        const privada = crearVentanaPrivada();
        privada?.focus();
      }
    },
    { type: "separator" },
    {
      label: "Salir",
      click: () => {
        saliendo = true;
        app.quit();
      }
    }]
    )
  );
  if (ES_WIN) tray.on("click", () => mostrarVentana());
  return tray;
}

function registrarAtajoGlobal() {
  try {
    return globalShortcut.register(HOTKEY_MOSTRAR, alternarVentana) === true;
  } catch {
    return false;
  }
}

function enlaceEnArgv(argv) {
  return (Array.isArray(argv) ? argv : []).find((arg) => /^juxa:\/\//i.test(String(arg))) || null;
}

function abrirRutaDeepLink(ruta) {const __ctx = contextoActual();
  if (!ruta || !__ctx.win) return false;
  const url =
  ruta.action === "search" ?
  `${SEARCH_PAGE_URL}?q=${encodeURIComponent(ruta.query)}` :
  ruta.url;
  if (!url) return false;
  mostrarVentana();
  abrirEnTab(url);
  return true;
}

function manejarDeepLink(raw) {const __ctx = contextoActual();
  const ruta = destinoDeepLink(raw);
  if (!ruta) return false;
  if (!__ctx.win && app.isReady() && profileStore) mostrarVentana();
  if (!__ctx.win) {
    deepLinkPendiente = ruta;
    return true;
  }
  return abrirRutaDeepLink(ruta);
}

function altoSuperior() {const __ctx = contextoActual();
  if (__ctx.panelKind) return __ctx.panelKind === "settings" ? 430 : 360;
  return TOOLBAR_HEIGHT + (__ctx.omniboxAbierto ? SUGGEST_HEIGHT : 0);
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
  // HTTPS-only por defecto: una URL http:// se intenta por https.
  if (/^http:\/\//i.test(t) && process.env.BARRY_HTTPS_ONLY !== "0") {
    return t.replace(/^http:\/\//i, "https://");
  }
  if (/^https?:\/\//i.test(t)) return t;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(t)) return `https://${t}`;
  if (searchEngine === "barry") return `${SEARCH_PAGE_URL}?q=${encodeURIComponent(t)}`;
  if (searchEngine === "custom") return String(searchTemplate || "").replace(/\{query\}/g, encodeURIComponent(t));
  return `${searchTemplate}${encodeURIComponent(t)}`;
}

function boundsPagina() {const __ctx = contextoActual();
  if (!__ctx.win) return { x: 0, y: altoSuperior(), width: 0, height: 0 };
  const [width, height] = __ctx.win.getContentSize();
  const alto = Math.min(altoSuperior(), Math.max(TOOLBAR_HEIGHT, height - 120));
  return {
    x: 0,
    y: alto,
    width,
    height: Math.max(0, height - alto)
  };
}

function actualizarBounds() {const __ctx = contextoActual();
  if (!__ctx.win || !__ctx.shellView) return;
  const [width, height] = __ctx.win.getContentSize();
  // Ajustes y modo lectura son modales de ventana completa: el shell ocupa
  // todo y la página se oculta; al cerrar se restaura la geometría normal.
  if (__ctx.panelKind === "settings" || __ctx.panelKind === "reader") {
    __ctx.shellView.setBounds({ x: 0, y: 0, width, height });
    const activa = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
    if (activa) activa.view.setBounds({ x: 0, y: 0, width, height: 0 });
    return;
  }
  const alto = Math.min(altoSuperior(), Math.max(TOOLBAR_HEIGHT, height - 120));
  __ctx.shellView.setBounds({ x: 0, y: 0, width, height: alto });
  const activa = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  const otra = __ctx.splitViewId && __ctx.splitViewId !== __ctx.activeId ? __ctx.tabs.get(__ctx.splitViewId) : null;
  if (__ctx.webPanelView && __ctx.win && !__ctx.win.isDestroyed()) {
    const { pagina, panel } = boundsPanelLateral(boundsPagina());
    if (activa) activa.view.setBounds(pagina);
    __ctx.webPanelView.setBounds(panel);
  } else if (activa && otra) {
    const { izquierda, derecha } = boundsSplitDoble(boundsPagina());
    activa.view.setBounds(izquierda);
    otra.view.setBounds(derecha);
  } else if (activa) {
    activa.view.setBounds(boundsPagina());
  }
}

function enviarPanel() {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  __ctx.shellView.webContents.send("panel:update", {
    kind: __ctx.panelKind,
    history: historyStore ? historyStore.list() : [],
    favorites: bookmarksStore ? bookmarksStore.list() : [],
    downloads
  });
}

const GRUPOS_TAB = {
  azul: "#0b57d0", verde: "#34c759", amarillo: "#ffcc00",
  rojo: "#ff3b30", morado: "#af52de", gris: "#8e8e93"
};

function guardarSesion() {
  try {
    // Persiste TODAS las ventanas principales (tabs + bounds) para restaurarlas
    // entre reinicios. Incógnito (`auxiliar`) y el marketplace (fuera de
    // `contextosVentana`) son efímeros y no se guardan.
    const ventanas = [];
    for (const ctx of contextosVentana) {
      if (ctx.auxiliar) continue;
      if (!ctx.win || ctx.win.isDestroyed()) continue;
      const tabs = [...ctx.tabs.values()].map((t) => ({
        id: t.id,
        url: t.url,
        privada: Boolean(t.privada),
        pinned: Boolean(t.pinned),
        grupo: t.grupo || null,
        muted: t.view.webContents.isAudioMuted()
      }));
      ventanas.push({ bounds: ctx.win.getBounds(), tabs, activeId: ctx.activeId });
    }
    if (!ventanas.length) return;
    fs.writeFileSync(SESION_PATH(), JSON.stringify(serializarVentanas(ventanas), null, 2));
  } catch {/* best effort */}
}

function leerSesion() {
  try {
    const data = JSON.parse(fs.readFileSync(SESION_PATH(), "utf8"));
    return normalizarSesion(data);
  } catch {return null;}
}

// Lee la sesión multi-ventana persistida: [{ bounds, tabs, activeIndex }] o null.
function leerVentanas() {
  try {
    const data = JSON.parse(fs.readFileSync(SESION_PATH(), "utf8"));
    return normalizarVentanas(data);
  } catch {return null;}
}

// Crea una pestaña y le reaplica el estado persistido de la sesión anterior.
function restaurarTabSesion(entrada) {
  const tab = crearTab(entrada.url);
  if (entrada.pinned) tab.pinned = true;
  if (entrada.grupo) tab.grupo = entrada.grupo;
  if (entrada.muted) tab.view.webContents.setAudioMuted(true);
  return tab;
}

// Restaura las pestañas de una ventana desde una entrada de sesión
// `{ tabs, activeIndex }` (o null). Si no hay pestañas persistibles, abre una
// pestaña de inicio. Corre dentro del contexto ALS de la ventana.
function restaurarTabsDeSesion(ctx, sesion) {
  const entradas = sesion?.tabs?.length ? sesion.tabs : null;
  const inicial = entradas ? restaurarTabSesion(entradas[0]) : crearTab(START_URL);
  if (entradas) {
    for (const entrada of entradas.slice(1)) restaurarTabSesion(entrada);
    const idx = Number.isInteger(sesion.activeIndex) ? sesion.activeIndex : 0;
    const ids = [...ctx.tabs.keys()];
    if (ids[idx]) activarTab(ids[idx]);
  }
  activarTab(inicial.id);
}

// Core Web Vitals de campo: consentimiento explícito + agregación local.
function cwvHabilitado() {
  return settingsStore?.get("cwvEnabled", false) === true && cwvStore != null;
}

async function capturarCwvSiCorresponde(tab) {
  if (!cwvHabilitado() || tab?.privada) return;
  const origen = origenCwv(tab.url || "");
  if (!origen) return;
  try {
    const crudo = await tab.view.webContents.executeJavaScript(MEDICION_CWV);
    const muestra = parsearMuestraCwv(crudo);
    if (muestra) cwvStore.registrar(origen, muestra);
  } catch {

    /* medición best-effort: nunca bloquea la navegación */}
}

// Forma pública de una pestaña para el shell (sin file:// ni objetos internos).
function tabPublico(t) {
  return {
    id: t.id,
    url: String(t.url || "").startsWith("file:") ? "" : t.url,
    title: t.title,
    grupo: t.grupo || null,
    privada: Boolean(t.privada),
    muted: t.view.webContents.isAudioMuted(),
    pinned: Boolean(t.pinned),
    loading: Boolean(t.view.webContents.isLoading()),
    favicon: t.favicon || ""
  };
}

function enviarTabs(guardar = true) {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  __ctx.shellView.webContents.send("tabs:update", {
    activeId: __ctx.activeId,
    tabs: [...__ctx.tabs.values()].map(tabPublico)
  });
  if (guardar) guardarSesion();
  enviarNavEstado();
}

// Estado de navegación del tab activo (Chrome parity): habilita/deshabilita
// atrás/adelante e indica si está cargando (para recargar↔detener).
function enviarNavEstado(tab) {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  const t = tab || (__ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null);
  const wc = t?.view?.webContents;
  if (!wc) {__ctx.shellView.webContents.send("nav:state", { canGoBack: false, canGoForward: false, loading: false });return;}
  const nav = wc.navigationHistory;
  const canGoBack = Boolean(nav?.canGoBack?.() ?? wc.canGoBack?.());
  const canGoForward = Boolean(nav?.canGoForward?.() ?? wc.canGoForward?.());
  const loading = Boolean(wc.isLoading?.());
  __ctx.shellView.webContents.send("nav:state", { canGoBack, canGoForward, loading });
}

ipcMain.handle("tabs:group", (_e, grupo) => {
  const t = tabActiva();
  if (!t) return false;
  t.grupo = Object.hasOwn(GRUPOS_TAB, grupo) ? grupo : null;
  enviarTabs();
  return true;
});

// Reordenar pestañas arrastrando (Chrome parity): reconstruye el Map en el nuevo orden.
ipcMain.handle("tabs:reorder", (_e, ids) => {const __ctx = contextoActual();
  if (!Array.isArray(ids) || !ids.length) return false;
  const orden = new Map();
  for (const id of ids) {
    const t = __ctx.tabs.get(String(id));
    if (t) orden.set(String(id), t);
  }
  for (const [id, t] of __ctx.tabs) if (!orden.has(id)) orden.set(id, t);
  __ctx.tabs.clear();
  for (const [id, t] of orden) __ctx.tabs.set(id, t);
  enviarTabs();
  return true;
});

function permisoLocalPermitido(webContents, permission) {
  // Geolocalización para "Cerca de mí"; micrófono solo en la página local de
  // búsqueda (voz). El resto sigue fail-closed.
  if (permission !== "geolocation" && permission !== "media") return false;
  try {
    const url = new URL(webContents?.getURL?.() || "");
    return url.protocol === "file:" && url.pathname.endsWith("/search.html");
  } catch {
    return false;
  }
}

function origenDeWebContents(wc) {
  try {
    const u = new URL(wc?.getURL?.() || "");
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * Permisos por sitio (HITL): si ya hay decisión guardada se aplica; si no, se
 * pregunta con un diálogo nativo y se recuerda. Sin origen http(s) o sin store,
 * fail-closed. Nunca se concede en silencio.
 */
function resolverPermiso(wc, permission, callback) {const __ctx = contextoActual();
  if (permisoLocalPermitido(wc, permission)) {
    callback(true);
    return;
  }
  const origen = origenDeWebContents(wc);
  if (!origen || !PERMISOS.includes(permission)) {
    callback(false);
    return;
  }
  const guardada = permissionsStore?.decision?.(origen, permission);
  if (typeof guardada === "boolean") {
    callback(guardada);
    return;
  }
  if (!permissionsStore || !__ctx.win || __ctx.win.isDestroyed()) {
    callback(false);
    return;
  }
  const host = origen.replace(/^https?:\/\//, "");
  void dialog.
  showMessageBox(__ctx.win, {
    type: "question",
    title: "Permiso del sitio",
    message: `¿Permitir que ${host} use ${nombrePermiso(permission)}?`,
    detail: "Juxy guarda tu decisión para este sitio. Puedes revocarla en Ajustes → Permisos de sitios.",
    buttons: ["Permitir", "Bloquear"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }).
  then(({ response }) => {
    const permitido = response === 0;
    permissionsStore.registrar(origen, permission, permitido);
    callback(wc.isDestroyed() ? false : permitido);
  }).
  catch(() => callback(false));
}

function registrarDescargas() {
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    resolverPermiso(wc, permission, callback);
  });
  ses.on("will-download", (_event, item) => {const __ctx = contextoActual();
    const id = `dl_${++seq}`;
    downloadItems.set(id, item);
    const entrada = {
      id,
      fileName: item.getFilename(),
      url: item.getURL(),
      status: "downloading",
      receivedBytes: 0,
      totalBytes: item.getTotalBytes() || null,
      error: null
    };
    downloads.unshift(entrada);
    const destino = path.join(app.getPath("downloads"), item.getFilename());
    try {
      item.setSavePath(destino);
    } catch {

      /* el diálogo nativo decide si no se puede fijar */}
    // Ruta de guardado para abrir/mostrar la descarga terminada.
    entrada.path = destino;
    let ultimoEnvio = 0;
    item.on("updated", (_e, state) => {const __ctx = contextoActual();
      entrada.receivedBytes = item.getReceivedBytes();
      entrada.totalBytes = item.getTotalBytes() || null;
      if (state === "interrupted") {
        entrada.status = "failed";
        entrada.error = "Descarga interrumpida";
      }
      // Progreso en vivo, limitado a ~4/s para no saturar el shell.
      const ahora = Date.now();
      if (ahora - ultimoEnvio > 250 && __ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
        ultimoEnvio = ahora;
        __ctx.shellView.webContents.send("downloads:update", downloads);
        enviarPanel();
      }
    });
    item.once("done", (_e, state) => {const __ctx = contextoActual();
      downloadItems.delete(id);
      entrada.receivedBytes = item.getReceivedBytes();
      if (state === "completed") entrada.status = "completed";else
      if (state === "cancelled") entrada.status = "cancelled";else
      {
        entrada.status = "failed";
        entrada.error = "La descarga no se completó";
      }
      if (entrada.status === "completed" || entrada.status === "failed") {
        notificar(
          entrada.status === "completed" ? "Descarga completada" : "Descarga fallida",
          entrada.fileName,
          () => {
            mostrarVentana();
            mostrarPanel("downloads");
          }
        );
      }
      if (__ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
        __ctx.shellView.webContents.send("downloads:update", downloads);
      }
      enviarPanel();
    });
    if (__ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
      __ctx.shellView.webContents.send("downloads:update", downloads);
    }
    enviarPanel();
  });
}

function normalizarCuentaJxmail(data) {
  const raiz = data && typeof data === "object" ? data : {};
  const usuario = raiz.user ?? raiz.usuario ?? raiz.data?.user ?? raiz.data ?? raiz;
  const email = String(usuario?.email ?? "").trim();
  if (!email) return null;
  const nombre = String(usuario?.name ?? usuario?.nombre ?? "").trim() || null;
  const plan = String(usuario?.plan ?? usuario?.planCanonico ?? "free").trim() || "free";
  const workspaceId =
  String(
    usuario?.workspaceId ?? usuario?.tenantId ?? usuario?.workspace?.id ?? ""
  ).trim() || null;
  return { email, nombre, plan, workspaceId };
}

async function leerCuentaJxmail() {
  try {
    const ses = session.fromPartition(PARTITION);
    const respuesta = await ses.fetch(JXMAIL_ME, {
      headers: { accept: "application/json" }
    });
    if (!respuesta.ok) return null;
    return normalizarCuentaJxmail(await respuesta.json());
  } catch {
    return null;
  }
}

function colorFondoApp() {
  return nativeTheme.shouldUseDarkColors ? "#0f0e0d" : "#fafaf9";
}

function temaActual() {
  return {
    source: nativeTheme.themeSource,
    dark: nativeTheme.shouldUseDarkColors
  };
}

function enviarTema() {const __ctx = contextoActual();
  const t = temaActual();
  if (__ctx.win && !__ctx.win.isDestroyed()) {
    try {__ctx.win.setBackgroundColor(colorFondoApp());} catch {/* ventana sin bg */}
  }
  const destinos = [];
  if (__ctx.shellView?.webContents && !__ctx.shellView.webContents.isDestroyed()) {
    destinos.push(__ctx.shellView.webContents);
  }
  for (const tab of __ctx.tabs.values()) {
    if (tab.view.webContents && !tab.view.webContents.isDestroyed()) {
      destinos.push(tab.view.webContents);
    }
  }
  for (const destino of destinos) destino.send("theme:update", t);
}

nativeTheme.on("updated", enviarTema);

ipcMain.handle("find:start", (_e, texto, forward = true) => {
  const t = tabActiva();
  if (!t) return false;
  t.view.webContents.findInPage(String(texto || ""), { forward: forward !== false, findNext: true });
  return true;
});
ipcMain.handle("find:stop", () => {
  tabActiva()?.view.webContents.stopFindInPage("clearSelection");
  return true;
});
// Zoom por dominio (persistente): nivel por hostname, se reaplica al navegar.
const zoomPorDominio = new Map();
function dominioDeUrl(url) {
  try {return new URL(url).hostname.replace(/^www\./, "");} catch {return "";}
}
function ajustarZoom(delta) {
  const t = tabActiva();
  if (!t) return false;
  const wc = t.view.webContents;
  const nivel = delta === "reset" ?
  0 :
  Math.max(-3, Math.min(3, wc.getZoomLevel() + (Number(delta) || 0)));
  wc.setZoomLevel(nivel);
  const dom = dominioDeUrl(t.url);
  if (dom) zoomPorDominio.set(dom, nivel);
  return nivel;
}
ipcMain.handle("zoom:set", (_e, delta) => ajustarZoom(delta));
ipcMain.handle("page:print", () => {
  const t = tabActiva();
  if (!t) return false;
  t.view.webContents.print({});
  return true;
});
ipcMain.handle("page:save", async () => {const __ctx = contextoActual();
  const t = tabActiva();
  if (!t) return false;
  const nombre = (t.title || "barry-pagina").replace(/[^a-z0-9-_ ]/gi, "").trim().slice(0, 60) || "barry-pagina";
  const { canceled, filePath } = await dialog.showSaveDialog(__ctx.win, {
    title: "Guardar página",
    defaultPath: path.join(app.getPath("downloads"), `${nombre}.html`),
    filters: [{ name: "HTML", extensions: ["html"] }]
  });
  if (canceled || !filePath) return false;
  await t.view.webContents.savePage(filePath, "HTMLComplete");
  return true;
});

async function capturarPagina() {const __ctx = contextoActual();
  const t = tabActiva();
  if (!t) return false;
  const imagen = await t.view.webContents.capturePage();
  const nombre = (t.title || "barry-captura").replace(/[^a-z0-9-_ ]/gi, "").trim().slice(0, 60) || "barry-captura";
  const { canceled, filePath } = await dialog.showSaveDialog(__ctx.win, {
    title: "Guardar captura de pantalla",
    defaultPath: path.join(app.getPath("downloads"), `${nombre}.png`),
    filters: [{ name: "PNG", extensions: ["png"] }]
  });
  if (canceled || !filePath) return false;
  await fs.promises.writeFile(filePath, imagen.toPNG());
  return true;
}
ipcMain.handle("capture:page", () => capturarPagina());

// Picture-in-picture: manda el primer <video> de la pestaña activa a PiP.
async function activarPiP() {
  const t = tabActiva();
  if (!t) return false;
  const wc = t.view?.webContents;
  if (!wc || wc.isDestroyed()) return false;
  try {
    return await wc.executeJavaScript(
      `(() => {
        if (!document.pictureInPictureEnabled) return "unsupported";
        const v = document.querySelector("video");
        if (!v) return "no-video";
        if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(() => {}); return "exit"; }
        v.requestPictureInPicture().then(() => {}).catch(() => {});
        return "ok";
      })()`,
      true
    );
  } catch {
    return false;
  }
}
ipcMain.handle("page:pip", () => activarPiP());

// El contexto de página viaja al BFF/IA: se redactan identificadores directos
// antes de salir del proceso main. No sustituye a la redacción server-side.
function redactarPII(texto) {
  return String(texto || "").
  replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[correo]").
  replace(/\b(?:\+?52\s?)?(?:\d[\s-]?){10}\b/g, "[teléfono]").
  replace(/\b(?:\d[ -]?){13,19}\b/g, "[número]").
  replace(/\b[A-Z]{4}\d{6}[A-Z0-9]{0,3}\b/gi, "[RFC]").
  replace(/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/g, "[SSN]");
}

ipcMain.handle("password:generate", (_e, opciones = {}) => {
  try {
    const password = opciones?.passphrase ?
    generarPassphrase({ palabras: opciones.palabras, separador: opciones.separador }) :
    generarPassword({
      longitud: opciones?.longitud,
      mayusculas: opciones?.mayusculas !== false,
      minusculas: opciones?.minusculas !== false,
      numeros: opciones?.numeros !== false,
      simbolos: opciones?.simbolos !== false,
      evitarAmbiguos: opciones?.evitarAmbiguos !== false
    });
    return { ok: true, password, fuerza: fuerza(password) };
  } catch (error) {
    return { ok: false, error: String(error?.message || "error") };
  }
});

ipcMain.handle("safe:permitir", (_e, host) => {
  const limpio = String(host || "").trim();
  if (!limpio) return false;
  safeBrowsing?.permitir(limpio);
  return true;
});

ipcMain.handle("safe:estado", () => safeBrowsing ? safeBrowsing.estado : null);

ipcMain.handle("page:context", async () => {
  const t = tabActiva();
  if (!t) return null;
  try {
    const contexto = await t.view.webContents.executeJavaScript(`({
      title: document.title,
      url: location.href,
      text: (document.body?.innerText || "").slice(0, 6000),
    })`);
    return contexto ? { ...contexto, text: redactarPII(contexto.text) } : null;
  } catch {
    return null;
  }
});

ipcMain.handle("share:qr", async () => {
  const t = tabActiva();
  if (!t) return null;
  try {
    return await QRCode.toDataURL(t.url, { margin: 1, width: 240 });
  } catch {
    return null;
  }
});

ipcMain.handle("profile:list", () => ({
  activeId: profileStore?.active()?.id ?? "principal",
  profiles: profileStore?.list() ?? []
}));
ipcMain.handle("profile:create", (_e, nombre) => {
  const creado = profileStore?.create(nombre);
  return creado ?? null;
});
ipcMain.handle("profile:set", (_e, id) => {
  const ok = profileStore?.setActive(id) === true;
  if (ok) {
    app.relaunch();
    setTimeout(() => app.quit(), 80);
  }
  return ok;
});

// Permisos por sitio: listado para Ajustes y revocación.
ipcMain.handle("permissions:list", () => ({
  ok: true,
  permisos: permissionsStore ? permissionsStore.listar() : []
}));
ipcMain.handle("permissions:revoke", (_e, entrada) => {
  const origen = String(entrada?.origin || "");
  const permiso = String(entrada?.permission || "");
  if (!origen || !permiso) return { ok: false, error: "incompleto" };
  const ok = permissionsStore?.revocar?.(origen, permiso) === true;
  return { ok };
});

ipcMain.handle("autofill:list", () => {
  const t = tabActiva();
  if (!t) return [];
  let origin = "";
  try {origin = new URL(t.url).origin;} catch {return [];}
  return (passwordStore?.list() || []).filter((e) => {
    try {return new URL(e.origin).origin === origin;} catch {return false;}
  });
});

ipcMain.handle("autofill:fill", async (_e, id) => {
  const t = tabActiva();
  if (!t || !passwordStore) return false;
  const entrada = passwordStore.list().find((e) => e.id === id);
  if (!entrada) return false;
  let origen = "";
  try {origen = new URL(t.url).origin;} catch {return false;}
  let origenEntrada = "";
  try {origenEntrada = new URL(entrada.origin).origin;} catch {return false;}
  if (origen !== origenEntrada) return false;
  const credencial = passwordStore?.obtener?.(id);
  const password = credencial?.password || "";
  if (!password) return false;
  tocarBoveda();
  try {
    await t.view.webContents.executeJavaScript(`(() => {
      const user = document.querySelector('input[type="email"], input[name*="user" i], input[autocomplete="username"]');
      const pass = document.querySelector('input[type="password"]');
      const set = (el, v) => {
        if (!el) return;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      };
      set(user, ${JSON.stringify(entrada.username)});
      set(pass, ${JSON.stringify(password)});
      return Boolean(user || pass);
    })()`);
    return true;
  } catch {return false;}
});

function estadoBovedaParaUI() {
  const estado = passwordStore?.estado?.() ?? {
    existe: false,
    bloqueada: true,
    desbloqueada: false,
    entradas: [],
    lockMs: LOCK_MS_DEFECTO,
    legadoEntradas: 0,
    migracionPendiente: false,
    legadoPendiente: false
  };
  return { disponible: true, cifrado: "aes-256-gcm", ...estado };
}

function resultadoBoveda(fn) {
  try {
    const resultado = fn();
    return resultado && typeof resultado === "object" && "ok" in resultado ?
    resultado :
    { ok: true, ...(resultado && typeof resultado === "object" ? resultado : {}) };
  } catch (error) {
    return { ok: false, error: error?.code || "error", detail: error?.message || String(error) };
  }
}

function fechaArchivo() {
  return new Date().toISOString().slice(0, 10);
}

ipcMain.handle("passwords:status", () => estadoBovedaParaUI());
ipcMain.handle("passwords:list", () => {
  const estado = estadoBovedaParaUI();
  if (estado.desbloqueada) tocarBoveda();
  return { ...estado, entradas: estado.entradas };
});
ipcMain.handle("passwords:hygiene", () => {
  if (!passwordStore || !passwordStore.estaDesbloqueada?.()) return [];
  tocarBoveda();
  return passwordStore.diagnosticoHygiene();
});
ipcMain.handle("passwords:crear", (_e, password) => resultadoBoveda(() => {
  const resultado = passwordStore.crear(password);
  programarBloqueoBoveda();
  return resultado;
}));
ipcMain.handle("passwords:desbloquear", (_e, password) => resultadoBoveda(() => {
  const resultado = passwordStore.desbloquear(password);
  programarBloqueoBoveda();
  return resultado;
}));
ipcMain.handle("passwords:bloquear", () => {
  bloquearBovedaAhora();
  return { ok: true };
});

// Autoguardado de contraseña: HITL antes de persistir (nunca en silencio).
ipcMain.on("tab:password-candidate", async (_evento, dato) => {const __ctx = contextoActual();
  if (!passwordStore || !dato) return;
  const origen = String(dato.origin || "");
  const usuario = String(dato.username || "").trim();
  const clave = String(dato.password || "");
  if (!/^https?:\/\//i.test(origen) || !usuario || !clave) return;
  let host = origen;
  try {host = new URL(origen).host;} catch {return;}
  try {
    const { dialog } = require("electron");
    const existentes = typeof passwordStore.list === "function" ? passwordStore.list() : [];
    const ya = existentes.find((p) => p.origin === origen && p.username === usuario);
    const { response } = await dialog.showMessageBox(__ctx.win ?? undefined, {
      type: "question",
      buttons: ya ? ["Actualizar", "Ahora no"] : ["Guardar", "Ahora no"],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      message: ya ? `¿Actualizar la contraseña de ${host}?` : `¿Guardar la contraseña de ${host}?`,
      detail: usuario
    });
    if (response !== 0) return;
    tocarBoveda();
    passwordStore.save({ origin: origen, username: usuario, password: clave });
  } catch {

    /* si la bóveda no está disponible, no se guarda nada */}
});

ipcMain.handle("passwords:touch", () => {
  const ok = passwordStore?.touch?.() === true;
  if (ok) programarBloqueoBoveda();
  return ok;
});
ipcMain.handle("passwords:save", (_e, input) => {
  tocarBoveda();
  return resultadoBoveda(() => passwordStore.save(input));
});
ipcMain.handle("passwords:remove", (_e, id) => {
  tocarBoveda();
  try {
    const eliminada = passwordStore.remove(id);
    return eliminada ? { ok: true } : { ok: false, error: "no_encontrada" };
  } catch (error) {
    return { ok: false, error: error?.code || "error" };
  }
});
ipcMain.handle("passwords:totp", (_e, id) => {
  tocarBoveda();
  return resultadoBoveda(() => passwordStore.codigoTOTP(id));
});
ipcMain.handle("passwords:hibp", (_e, password) => consultarHIBP(password));
ipcMain.handle("passwords:migrar-legado", () => {
  tocarBoveda();
  return resultadoBoveda(() => passwordStore.migrarLegado());
});
ipcMain.handle("passwords:import-csv", async () => {const __ctx = contextoActual();
  if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
  tocarBoveda();
  const seleccion = await dialog.showOpenDialog(__ctx.win, {
    title: "Importar contraseñas (CSV)",
    properties: ["openFile"],
    filters: [{ name: "CSV", extensions: ["csv"] }]
  });
  if (seleccion.canceled || !seleccion.filePaths[0]) return { ok: false, error: "cancelado" };
  try {
    const ruta = seleccion.filePaths[0];
    const info = fs.statSync(ruta);
    if (!info.isFile()) return { ok: false, error: "archivo_invalido" };
    if (info.size > 20 * 1024 * 1024) return { ok: false, error: "archivo_grande" };
    const texto = fs.readFileSync(ruta, "utf8");
    const parsed = importarCSV(texto);
    if (!parsed.ok) return parsed;
    const resumen = passwordStore.importar(parsed.entradas);
    return {
      ok: true,
      formato: parsed.formato,
      invalidasCsv: parsed.invalidas,
      ignoradasCsv: parsed.ignoradas,
      ...resumen
    };
  } catch (error) {
    return { ok: false, error: error?.code || "lectura" };
  }
});
ipcMain.handle("passwords:export-csv", async (_e, formato) => {const __ctx = contextoActual();
  if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
  tocarBoveda();
  try {
    const normalizado = formato === "bitwarden" ? "bitwarden" : "chrome";
    const seleccion = await dialog.showSaveDialog(__ctx.win, {
      title: `Exportar contraseñas (${normalizado === "bitwarden" ? "Bitwarden" : "Chrome"})`,
      defaultPath: path.join(app.getPath("downloads"), `barry-contrasenas-${normalizado}-${fechaArchivo()}.csv`),
      filters: [{ name: "CSV", extensions: ["csv"] }]
    });
    if (seleccion.canceled || !seleccion.filePath) return { ok: false, error: "cancelado" };
    if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
    const contenido = passwordStore.exportarCSV(normalizado);
    fs.mkdirSync(path.dirname(seleccion.filePath), { recursive: true });
    fs.writeFileSync(seleccion.filePath, contenido, { mode: 0o600 });
    return { ok: true, path: seleccion.filePath, formato: normalizado };
  } catch (error) {
    return { ok: false, error: error?.code || "no_guardado" };
  }
});
ipcMain.handle("passwords:export-encrypted", async () => {const __ctx = contextoActual();
  if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
  tocarBoveda();
  try {
    const seleccion = await dialog.showSaveDialog(__ctx.win, {
      title: "Exportar bóveda cifrada",
      defaultPath: path.join(app.getPath("downloads"), `barry-contrasenas-${fechaArchivo()}.barryvault`),
      filters: [{ name: "Bóveda Juxy", extensions: ["barryvault"] }]
    });
    if (seleccion.canceled || !seleccion.filePath) return { ok: false, error: "cancelado" };
    if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
    const contenido = passwordStore.exportarCifrado();
    fs.mkdirSync(path.dirname(seleccion.filePath), { recursive: true });
    fs.writeFileSync(seleccion.filePath, contenido, { mode: 0o600 });
    return { ok: true, path: seleccion.filePath };
  } catch (error) {
    return { ok: false, error: error?.code || "no_guardado" };
  }
});
ipcMain.handle("passwords:import-encrypted", async (_e, password) => {const __ctx = contextoActual();
  if (!passwordStore?.estaDesbloqueada?.()) return { ok: false, error: "bloqueada" };
  tocarBoveda();
  const seleccion = await dialog.showOpenDialog(__ctx.win, {
    title: "Importar bóveda cifrada",
    properties: ["openFile"],
    filters: [{ name: "Bóveda Juxy", extensions: ["barryvault"] }]
  });
  if (seleccion.canceled || !seleccion.filePaths[0]) return { ok: false, error: "cancelado" };
  try {
    const ruta = seleccion.filePaths[0];
    const info = fs.statSync(ruta);
    if (!info.isFile()) return { ok: false, error: "archivo_invalido" };
    if (info.size > 50 * 1024 * 1024) return { ok: false, error: "archivo_grande" };
    const texto = fs.readFileSync(ruta, "utf8");
    return { ok: true, ...passwordStore.importarCifrado(texto, password) };
  } catch (error) {
    return { ok: false, error: error?.code || "archivo_invalido" };
  }
});

ipcMain.handle("policy:get", () => politicaUrlActiva());
ipcMain.handle("policy:set", async (_e, input) => {
  const allowlist = Array.isArray(input?.allowlist) ? input.allowlist : [];
  const blocklist = Array.isArray(input?.blocklist) ? input.blocklist : [];
  const ruta = path.join(app.getPath("userData"), "barry-policy.json");
  try {
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, JSON.stringify({ allowlist, blocklist }, null, 2));
    politicaUrlCache = null;
    return politicaUrlActiva();
  } catch {
    return null;
  }
});

ipcMain.handle("start:background", () => settingsStore?.get("startBackground", "default") || "default");
ipcMain.handle("start:theme", () => temaActual());
ipcMain.handle("start:set-theme", (_e, source) => {
  nativeTheme.themeSource = ["system", "light", "dark"].includes(source) ? source : "system";
  enviarTema();
  return temaActual();
});

function enviarCuentaJxmail() {const __ctx = contextoActual();
  const destinos = [];
  if (__ctx.shellView?.webContents && !__ctx.shellView.webContents.isDestroyed()) {
    destinos.push(__ctx.shellView.webContents);
  }
  for (const tab of __ctx.tabs.values()) {
    if (tab.view.webContents && !tab.view.webContents.isDestroyed()) {
      destinos.push(tab.view.webContents);
    }
  }
  for (const destino of destinos) destino.send("cuenta:update", cuentaJxmail);
}

async function actualizarCuentaJxmail() {
  cuentaJxmail = await leerCuentaJxmail();
  enviarCuentaJxmail();
  return cuentaJxmail;
}

function crearTab(url = START_URL, privada = false) {const __ctx = contextoActual();
  const id = `tab_${++seq}`;
  const view = new WebContentsView({
    webPreferences: {
      partition: privada ? "incognito" : PARTITION,
      preload: path.join(__dirname, "renderer", "start-preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });

  const tab = {
    id,
    url: START_URL,
    title: "Nueva pestaña",
    view,
    privada: Boolean(privada),
    favicon: "",
    extensionCss: new Map(),
    extensionWorlds: new Map()
  };
  __ctx.tabs.set(id, tab);
  registrarSenderContexto(view.webContents, __ctx);
  const onCtx = (evento, listener) => view.webContents.on(evento, enContexto(__ctx, listener));
  onCtx("page-favicon-updated", (_e, urls) => {
    if (Array.isArray(urls) && urls[0]) {tab.favicon = urls[0];enviarTabs(false);}
  });
  view.webContents.setWindowOpenHandler(enContexto(__ctx, ({ url: destino }) => {const __ctx = contextoActual();
    const politica = politicaUrlActiva();
    const permiso = evaluarUrl(destino, politica);
    if (!permiso.permitido) {
      __ctx.shellView?.webContents.send("policy:blocked", { url: destino, motivo: permiso.motivo });
      return { action: "deny" };
    }
    if (esUrlSegura(destino)) crearTab(destino, tab.privada);
    return { action: "deny" };
  }));

  onCtx("will-navigate", (evento, destino) => {const __ctx = contextoActual();
    const sb = safeBrowsing?.evaluar(destino);
    if (sb && sb.veredicto !== "permitido") {
      evento.preventDefault();
      const motivo = encodeURIComponent(sb.motivo || sb.veredicto);
      const host = encodeURIComponent(sb.host || "");
      void view.webContents.loadURL(`${BLOCKED_URL}?reason=${motivo}&host=${host}&url=${encodeURIComponent(destino)}`);
      return;
    }
    if (String(destino).startsWith("file:") || String(destino).startsWith(ERROR_URL)) return;
    const permiso = evaluarUrl(destino, politicaUrlActiva());
    if (!permiso.permitido) {
      evento.preventDefault();
      __ctx.shellView?.webContents.send("policy:blocked", { url: destino, motivo: permiso.motivo });
    }
  });

  onCtx("did-navigate", (_e, destino) => {const __ctx = contextoActual();
    const t = __ctx.tabs.get(id);
    if (!t) return;
    enviarNavEstado(tab);
    // Las hojas insertadas por insertCSS mueren con la navegación.
    t.extensionCss = new Map();
    // La página de error es local: el omnibox conserva la URL que falló.
    if (destino.startsWith(ERROR_URL)) return;
    t.url = destino;
    const zoomGuardado = zoomPorDominio.get(dominioDeUrl(destino));
    if (typeof zoomGuardado === "number") view.webContents.setZoomLevel(zoomGuardado);
    if (historyStore && !t.privada && /^https?:\/\//i.test(destino)) historyStore.add({ url: destino, title: t.title });
    enviarTabs();
    enviarPanel();
  });

  onCtx("did-start-loading", () => enviarTabs(false));
  onCtx("did-stop-loading", () => enviarTabs(false));
  onCtx("did-navigate-in-page", () => {const __ctx = contextoActual();if (id === __ctx.activeId) enviarNavEstado();});

  onCtx("dom-ready", () => {
    void inyectarContentScriptsEnTab(tab, "document_end");
    void ocultarBannersCookies(tab);
    void aplicarDarkForzado(tab);
  });

  onCtx("media-started-playing", () => {
    if (!mediaHistoryStore || tab.privada) return;
    const url = view.webContents.getURL();
    const title = view.webContents.getTitle();
    if (/^https?:/i.test(url)) mediaHistoryStore.agregar({ url, title });
  });

  onCtx("did-finish-load", () => {
    void inyectarContentScriptsEnTab(tab, "document_idle");
    void capturarCwvSiCorresponde(tab);
    if (!view.webContents.getURL().startsWith(JXMAIL_URL)) return;
    void actualizarCuentaJxmail();
  });

  onCtx("found-in-page", (_e, resultado) => {const __ctx = contextoActual();
    __ctx.shellView?.webContents.send("find:result", {
      activo: resultado.activeMatchOrdinal || 0,
      total: resultado.matches || 0
    });
  });

  onCtx("page-title-updated", (_e, title) => {const __ctx = contextoActual();
    const t = __ctx.tabs.get(id);
    if (!t) return;
    t.title = title;
    historyStore?.updateTitle(t.url, title);
    enviarTabs();
  });

  onCtx("did-fail-load", (_e, code, desc, validatedURL, isMainFrame) => {const __ctx = contextoActual();
    const t = __ctx.tabs.get(id);
    if (!t) return;
    if (!isMainFrame || code === -3) return;
    if (String(validatedURL).startsWith("file:") || String(validatedURL).startsWith(ERROR_URL)) return;
    t.title = "No se pudo conectar";
    t.url = validatedURL;
    enviarTabs();
    const errorUrl = `${ERROR_URL}?code=${encodeURIComponent(code)}&desc=${encodeURIComponent(desc)}&url=${encodeURIComponent(validatedURL)}`;
    void view.webContents.loadURL(errorUrl);
  });

  if (esUrlSegura(url) || String(url).startsWith("file:")) {
    if (/^https?:/i.test(url)) {
      const permiso = evaluarUrl(url, politicaUrlActiva());
      if (!permiso.permitido) {
        __ctx.shellView?.webContents.send("policy:blocked", { url, motivo: permiso.motivo });
        view.webContents.loadURL("about:blank");
      } else {
        view.webContents.loadURL(url);
      }
    } else {
      view.webContents.loadURL(url);
    }
  } else {
    view.webContents.loadURL("about:blank");
  }
  return tab;
}

function activarTab(id) {const __ctx = contextoActual();
  const tab = __ctx.tabs.get(id);
  if (!tab || !__ctx.win) return;
  const anterior = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  if (anterior && anterior.id !== id) __ctx.win.contentView.removeChildView(anterior.view);
  __ctx.activeId = id;
  __ctx.win.contentView.addChildView(tab.view);
  tab.view.setBounds(boundsPagina());
  enviarTabs();
}


const MAX_CLOSED = 20;

function cerrarTab(id) {const __ctx = contextoActual();
  const tab = __ctx.tabs.get(id);
  if (!tab) return;
  if (/^https?:\/\//i.test(tab.url || "")) {
    __ctx.closedTabs.push({ url: tab.url, title: tab.title || tab.url, privada: Boolean(tab.privada) });
    if (__ctx.closedTabs.length > MAX_CLOSED) __ctx.closedTabs.shift();
  }
  if (__ctx.activeId === id) __ctx.win?.contentView.removeChildView(tab.view);
  tab.view.webContents.close();
  __ctx.tabs.delete(id);
  if (__ctx.tabs.size === 0) {
    const nueva = crearTab(START_URL);
    activarTab(nueva.id);
  } else if (__ctx.activeId === id) {
    activarTab([...__ctx.tabs.keys()][0]);
  }
  enviarTabs();
}

function reabrirTabCerrada() {const __ctx = contextoActual();
  while (__ctx.closedTabs.length) {
    const ultima = __ctx.closedTabs.pop();
    if (!ultima || !/^https?:\/\//i.test(ultima.url)) continue;
    const tab = crearTab(ultima.url, ultima.privada);
    activarTab(tab.id);
    return tab.id;
  }
  return null;
}

function tabActiva() {const __ctx = contextoActual();
  return __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
}

function enfocarOmnibox() {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  void __ctx.shellView.webContents.executeJavaScript(
    "(() => { const el = document.getElementById('url'); if (!el) return; el.focus(); el.select(); })()"
  );
}

function abrirAjustes() {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  __ctx.shellView.webContents.send("panel:open-request", "settings");
}

function mostrarPanel(kind) {const __ctx = contextoActual();
  if (!__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  __ctx.shellView.webContents.send("panel:open-request", kind);
}

function esContextoShell(evento) {const __ctx = contextoActual();
  return Boolean(
    __ctx.shellView &&
    !__ctx.shellView.webContents.isDestroyed() &&
    evento?.sender?.id === __ctx.shellView.webContents.id
  );
}

function extensionPublica(registro) {
  const matches = [...new Set(registro.contentScripts.flatMap((script) => script.matches))];
  return {
    key: registro.id,
    id: registro.id,
    name: registro.name,
    version: registro.version,
    description: registro.description,
    manifestVersion: 3,
    permissions: [...registro.permissions],
    permissionDetails: registro.permissions.map((id) => describirPermiso(id)).filter(Boolean),
    hostPermissions: matches,
    matches,
    warnings: [],
    enabled: registro.enabled,
    loaded: registro.enabled,
    managed: true,
    status: registro.enabled ? "active" : "disabled",
    error: extensionErrors.get(registro.id) || null,
    actionTitle: registro.action?.defaultTitle || null,
    installedAt: registro.installedAt,
    updatedAt: registro.updatedAt,
    source: registro.source
  };
}

function estadoExtensiones() {
  if (!extensionStore) {
    return { ok: true, ready: false, empty: true, active: 0, developerMode: false, extensions: [] };
  }
  const extensiones = extensionStore.list().map(extensionPublica);
  return {
    ok: true,
    ready: true,
    empty: extensiones.length === 0,
    active: extensiones.filter((extension) => extension.enabled).length,
    developerMode: extensionStore.developerMode(),
    extensions: extensiones
  };
}

function registrarErrorExtension(id, error) {
  const mensaje = recorte(String(error?.message || error || "error_desconocido"), 400);
  extensionErrors.set(id, mensaje);
}

function limpiarErrorExtension(id) {
  extensionErrors.delete(id);
}

function mundoExtension(tab, id) {
  if (!tab.extensionWorlds) tab.extensionWorlds = new Map();
  if (!tab.extensionWorlds.has(id)) {
    extensionWorldSeq += 1;
    tab.extensionWorlds.set(id, 1000 + extensionWorldSeq % 100000000);
  }
  return tab.extensionWorlds.get(id);
}

async function insertarCssExtension(tab, extension, ruta) {
  const wc = tab.view.webContents;
  if (!wc || wc.isDestroyed()) return;
  if (!tab.extensionCss) tab.extensionCss = new Map();
  const porExtension = tab.extensionCss.get(extension.id) || new Map();
  if (porExtension.has(ruta)) return;
  const css = extensionInstaller.leerArchivo(extension.id, ruta);
  const key = await wc.insertCSS(css, { cssOrigin: "author" });
  porExtension.set(ruta, key);
  tab.extensionCss.set(extension.id, porExtension);
}

// Oculta banners de cookies comunes inyectando CSS (sin scripts de terceros).
async function ocultarBannersCookies(tab) {
  if (!tab || tab.privada) return;
  const wc = tab.view?.webContents;
  if (!wc || wc.isDestroyed()) return;
  const css = cssOcultarCookies();
  if (!css) return;
  try {
    const key = await wc.insertCSS(css, { cssOrigin: "author" });
    if (tab.bannerCssKeys) tab.bannerCssKeys.push(key);
  } catch {

    /* best-effort */}
}

// Modo oscuro forzado (opt-in): invierte el sitio y re-invierte media.
let forzarOscuroSitios = false;
async function aplicarDarkForzado(tab) {
  if (!tab || tab.privada) return;
  const wc = tab.view?.webContents;
  if (!wc || wc.isDestroyed()) return;
  tab.darkCssKeys = tab.darkCssKeys || [];
  for (const k of tab.darkCssKeys) {
    try {
      await wc.removeInsertedCSS(k);
    } catch {

      /* la hoja pudo morir con la navegación */}
  }
  tab.darkCssKeys = [];
  if (!forzarOscuroSitios) return;
  try {
    const key = await wc.insertCSS(cssDarkForzado(), { cssOrigin: "author" });
    tab.darkCssKeys.push(key);
  } catch {

    /* best-effort */}
}
function alternarDarkForzado() {
  forzarOscuroSitios = !forzarOscuroSitios;
  for (const contexto of contextosVentana) {
    for (const tab of contexto.tabs.values()) void aplicarDarkForzado(tab);
  }
}
// Pestañas verticales (opcional, layout por CSS en el shell).
let tabsVerticales = false;
function alternarTabsVerticales() {
  tabsVerticales = !tabsVerticales;
  for (const contexto of contextosVentana) {
    const wc = contexto.shellView?.webContents;
    if (!wc || wc.isDestroyed()) continue;
    try {
      wc.insertCSS(cssTabsVerticales());
      wc.executeJavaScript(`document.body.classList.toggle('tabs-verticales', ${tabsVerticales})`);
    } catch { /* best-effort */ }
  }
}

// Densidad de UI (compacta/cómoda). Additive.
let densidadCompacta = false;
function alternarDensidad() {
  densidadCompacta = !densidadCompacta;
  for (const contexto of contextosVentana) {
    const wc = contexto.shellView?.webContents;
    if (!wc || wc.isDestroyed()) continue;
    try {
      const css = cssDensidad(densidadCompacta);
      if (css) wc.insertCSS(css);
      wc.executeJavaScript(`document.body.classList.toggle('densidad-compacta', ${densidadCompacta})`);
    } catch { /* best-effort */ }
  }
}

// Split view: muestra una segunda pestaña al lado de la activa.

function alternarSplitView() {const __ctx = contextoActual();
  if (__ctx.splitViewId) {
    const otra = __ctx.tabs.get(__ctx.splitViewId);
    if (otra && __ctx.win && !__ctx.win.isDestroyed()) __ctx.win.contentView.removeChildView(otra.view);
    __ctx.splitViewId = null;
  } else {
    const candidato = [...__ctx.tabs.keys()].find((id) => {const __ctx = contextoActual();return id !== __ctx.activeId;});
    if (!candidato) return false;
    __ctx.splitViewId = candidato;
    const otra = __ctx.tabs.get(__ctx.splitViewId);
    if (otra && __ctx.win && !__ctx.win.isDestroyed()) __ctx.win.contentView.addChildView(otra.view);
  }
  try {actualizarBounds();} catch {/* sin ventana */}
  return true;
}

// Web panel: barra lateral con una vista web (por defecto JUXA).

function alternarWebPanel() {const __ctx = contextoActual();
  if (__ctx.webPanelView) {
    try {__ctx.win?.contentView.removeChildView(__ctx.webPanelView);} catch {/* noop */}
    try {__ctx.webPanelView.webContents.close();} catch {/* noop */}
    __ctx.webPanelView = null;
  } else {
    if (!__ctx.win || __ctx.win.isDestroyed()) return false;
    __ctx.webPanelView = new WebContentsView({ webPreferences: { sandbox: true } });
    __ctx.win.contentView.addChildView(__ctx.webPanelView);
    void __ctx.webPanelView.webContents.loadURL("https://juxa.io");
  }
  try {actualizarBounds();} catch {/* sin ventana */}
  return true;
}

async function inyectarContentScriptsEnTab(tab, runAt) {
  if (!extensionStore || !extensionInstaller || !tab || tab.privada) return;
  const wc = tab.view.webContents;
  if (!wc || wc.isDestroyed()) return;
  const url = wc.getURL();
  const seleccion = seleccionarParaUrl(extensionStore.list(), url, {
    privada: tab.privada,
    politica: politicaUrlActiva(),
    runAt
  });
  for (const { extension, contentScripts } of seleccion) {
    for (const script of contentScripts) {
      for (const ruta of script.css) {
        try {
          await insertarCssExtension(tab, extension, ruta);
        } catch (error) {
          registrarErrorExtension(extension.id, `${ruta}: ${error?.message || error}`);
        }
      }
      for (const ruta of script.js) {
        if (wc.isDestroyed()) return;
        try {
          const codigo = extensionInstaller.leerArchivo(extension.id, ruta);
          await wc.executeJavaScriptInIsolatedWorld(mundoExtension(tab, extension.id), [{ code: codigo }], false);
        } catch (error) {
          registrarErrorExtension(extension.id, `${ruta}: ${error?.message || error}`);
        }
      }
    }
  }
}

async function retirarCssExtension(extensionId) {
  for (const contexto of contextosVentana) for (const tab of contexto.tabs.values()) {
    const porExtension = tab.extensionCss?.get(extensionId);
    if (!porExtension) continue;
    for (const key of porExtension.values()) {
      try {
        await tab.view.webContents.removeInsertedCSS(key);
      } catch {

        /* la pestaña pudo navegar o cerrarse */}
    }
    tab.extensionCss.delete(extensionId);
  }
}

async function aplicarExtensionEnTabs(registro) {
  if (!registro?.enabled) return;
  for (const contexto of contextosVentana) for (const tab of [...contexto.tabs.values()]) {
    if (tab.privada) continue;
    await inyectarContentScriptsEnTab(tab, "document_end");
    await inyectarContentScriptsEnTab(tab, "document_idle");
  }
}

function detalleErrorExtension(error) {
  if (error instanceof ExtensionError) {
    return {
      ok: false,
      error: error.codigo,
      detail: error.message,
      errors: error.errores.map((item) => item?.mensaje || item?.codigo).filter(Boolean)
    };
  }
  return { ok: false, error: "instalacion_fallida", detail: String(error?.message || error || "error_desconocido") };
}

function resultadoInstalacion(registro) {
  return { ok: true, extension: extensionPublica(registro), warnings: [] };
}

async function catalogoExtensiones() {
  try {
    const r = await fetch(`${EXTENSIONS_URL}/extensions`, { signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    return {
      ok: true,
      extensions: (Array.isArray(j.extensions) ? j.extensions : []).map((e) => ({
        id: String(e.id || ""),
        nombre: String(e.nombre || e.name || "").slice(0, 80),
        descripcion: String(e.descripcion || e.description || "").slice(0, 240),
        version: String(e.version || "").slice(0, 20),
        autor: String(e.autor || e.author || "").slice(0, 60),
        url: /^https?:\/\//i.test(e.url || "") ? e.url : null
      })).filter((e) => e.id)
    };
  } catch (error) {
    return { ok: false, error: String(error?.message || "catalogo_no_disponible") };
  }
}

function esContextoMarketplace(evento) {
  return Boolean(
    marketplaceWin &&
    !marketplaceWin.isDestroyed() &&
    evento?.sender?.id === marketplaceWin.webContents.id
  );
}

function catalogoInstallHabilitado() {
  return Boolean(JUXY_EXTENSIONS_PUBLIC_KEY && extensionStore && extensionInstaller);
}

function crearInstaladorRemotoCatalogo() {
  if (!catalogoInstallHabilitado()) return null;
  try {
    return crearInstaladorRemoto({
      baseUrl: EXTENSIONS_URL,
      publicKeyPem: JUXY_EXTENSIONS_PUBLIC_KEY,
      installer: extensionInstaller,
      tempDir: app.getPath("temp")
    });
  } catch {
    return null;
  }
}

function abrirMarketplace() {
  if (marketplaceWin && !marketplaceWin.isDestroyed()) {
    marketplaceWin.show();
    marketplaceWin.focus();
    return true;
  }
  const bounds = boundsAuxiliares(0.78);
  marketplaceWin = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 620,
    title: "Marketplace de extensiones — Juxy by JUXA",
    icon: iconoJuxy(512),
    backgroundColor: colorFondoApp(),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "renderer", "marketplace-preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  ventanasAuxiliares.add(marketplaceWin);
  marketplaceWin.on("closed", () => {
    ventanasAuxiliares.delete(marketplaceWin);
    marketplaceWin = null;
  });
  marketplaceWin.loadFile(path.join(__dirname, "renderer", "marketplace.html"));
  return true;
}

function esContextoOnboarding(evento) {
  return Boolean(
    onboardingWin &&
    !onboardingWin.isDestroyed() &&
    evento?.sender?.id === onboardingWin.webContents.id
  );
}

// Onboarding de primer uso (estilo grandes navegadores): bienvenida → motor →
// listo. Se muestra una sola vez (settingsStore.onboardingDone).
function abrirOnboarding() {
  if (onboardingWin && !onboardingWin.isDestroyed()) {
    onboardingWin.show();
    onboardingWin.focus();
    return true;
  }
  const bounds = boundsAuxiliares(0.72);
  onboardingWin = new BrowserWindow({
    ...bounds,
    minWidth: 720,
    minHeight: 560,
    title: "Bienvenido a Juxy — JUXA",
    icon: iconoJuxy(512),
    backgroundColor: colorFondoApp(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "renderer", "onboarding-preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  ventanasAuxiliares.add(onboardingWin);
  onboardingWin.on("closed", () => {
    ventanasAuxiliares.delete(onboardingWin);
    onboardingWin = null;
  });
  onboardingWin.loadFile(path.join(__dirname, "renderer", "onboarding.html"));
  return true;
}

async function instalarExtension(tipo, parent = __ctx.win) {const __ctx = contextoActual();
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  if (tipo === "folder" && !extensionStore.developerMode()) {
    return {
      ok: false,
      error: "developer_mode_requerido",
      detail: "Activa el modo desarrollador en Ajustes → Extensiones para instalar carpetas sin empaquetar."
    };
  }
  const opciones = tipo === "folder" ?
  { properties: ["openDirectory"], title: "Instalar extensión desde carpeta" } :
  { properties: ["openFile"], filters: [{ name: "Extensión ZIP", extensions: ["zip"] }], title: "Instalar extensión desde ZIP" };
  const seleccion = await dialog.showOpenDialog(parent || __ctx.win, opciones);
  if (seleccion.canceled || !seleccion.filePaths[0]) return { ok: false, error: "cancelado" };
  try {
    let registro;
    if (tipo === "folder") {
      registro = extensionInstaller.instalarDesdeCarpeta(seleccion.filePaths[0]);
    } else {
      const ruta = seleccion.filePaths[0];
      const info = fs.statSync(ruta);
      if (!info.isFile()) return { ok: false, error: "zip_no_encontrado" };
      if (info.size > extensionInstaller.limites.maxZipComprimido) {
        return { ok: false, error: "zip_grande", detail: `El ZIP supera ${extensionInstaller.limites.maxZipComprimido} bytes.` };
      }
      registro = extensionInstaller.instalarDesdeZip(fs.readFileSync(ruta));
    }
    limpiarErrorExtension(registro.id);
    await aplicarExtensionEnTabs(registro);
    notificar("Extensión instalada", `${registro.name} · v${registro.version}`, () => abrirAjustes());
    return resultadoInstalacion(registro);
  } catch (error) {
    return detalleErrorExtension(error);
  }
}

async function instalarExtensionDesdeCarpeta() {const __ctx = contextoActual();
  const resultado = await instalarExtension("folder");
  if (resultado.ok) {
    abrirAjustes();
    return;
  }
  if (resultado.error === "cancelado") return;
  await dialog.showMessageBox(__ctx.win, {
    type: "error",
    title: "No se pudo instalar la extensión",
    message: String(resultado.error || "error"),
    detail: [resultado.detail, ...(resultado.errors || [])].filter(Boolean).join("\n") || "Revisa el manifest."
  });
  abrirAjustes();
}

async function instalarExtensionDesdeZip() {const __ctx = contextoActual();
  const resultado = await instalarExtension("zip");
  if (resultado.ok) {
    abrirAjustes();
    return;
  }
  if (resultado.error === "cancelado") return;
  await dialog.showMessageBox(__ctx.win, {
    type: "error",
    title: "No se pudo instalar la extensión",
    message: String(resultado.error || "error"),
    detail: [resultado.detail, ...(resultado.errors || [])].filter(Boolean).join("\n") || "Revisa el manifest."
  });
  abrirAjustes();
}

function irAInicio() {
  tabActiva()?.view.webContents.loadURL(START_URL);
}

function mostrarAcercaDe() {
  void dialog.showMessageBox({
    type: "info",
    title: "Juxy by JUXA",
    message: "Juxy by JUXA",
    detail: `Versión ${app.getVersion()}\nNavegador de trabajo · JX Labs.`
  });
}

/** Muestra el device_id local y permite copiarlo; no hay secreto ni red. */
function mostrarIdDispositivo() {const __ctx = contextoActual();
  if (!devicePairingStore) return;
  const deviceId = devicePairingStore.id();
  const opciones = {
    type: "info",
    title: "Emparejar dispositivo",
    message: "ID de este dispositivo",
    detail: `${deviceId}\n\nEste identificador es local y no contiene secretos. Úsalo para emparejar Juxy con tu cuenta o panel.`,
    buttons: ["Copiar ID", "Cerrar"],
    defaultId: 0,
    cancelId: 1
  };
  const promesa = __ctx.win && !__ctx.win.isDestroyed() ?
  dialog.showMessageBox(__ctx.win, opciones) :
  dialog.showMessageBox(opciones);
  void promesa.then((respuesta) => {
    if (respuesta.response !== 0) return;
    clipboard.writeText(deviceId);
    notificar("ID de dispositivo copiado", deviceId, () => mostrarVentana());
  });
}

/** Ejecuta solo las acciones declarativas permitidas por el scheduler. */
async function ejecutarTareaProgramada(tarea) {
  if (tarea.type === "open_url") {
    abrirEnTab(tarea.payload.url);
    return;
  }
  if (tarea.type === "search") {
    abrirEnTab(`${SEARCH_PAGE_URL}?q=${encodeURIComponent(tarea.payload.query)}`);
    return;
  }
  if (tarea.type === "notify") {
    notificar("Recordatorio de Juxy", tarea.payload.message, () => mostrarVentana());
    return;
  }
  throw new Error("tipo_no_soportado");
}

async function tickScheduler() {const __ctx = contextoActual();
  if (!schedulerStore) return;
  try {
    const resultado = await schedulerStore.processDue(Date.now(), ejecutarTareaProgramada);
    for (const tarea of resultado.resultados) {
      // El recordatorio ya mostró su propia notificación.
      if (tarea.type === "notify") continue;
      notificar(
        tarea.ok ? "Tarea programada completada" : "Tarea programada fallida",
        tarea.ok ? tarea.label : `${tarea.label}: ${tarea.error}`,
        () => {
          mostrarVentana();
          abrirAjustes();
        }
      );
    }
    if (resultado.resultados.length && __ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
      __ctx.shellView.webContents.send("scheduler:update", schedulerStore.list());
    }
  } catch {

    /* el tick no debe tumbar el navegador */}
}

function iniciarScheduler() {
  if (schedulerTimer || !schedulerStore) return;
  schedulerTimer = setInterval(() => {
    void tickScheduler();
  }, 30_000);
  schedulerTimer.unref?.();
  const arranque = setTimeout(() => {
    void tickScheduler();
  }, 4_000);
  arranque.unref?.();
}

/**
 * Inicializa electron-updater solo con feed propio. Sin feed no se importa el
 * paquete ni se consulta la red; no existe fallback a GitHub.
 */
function crearActualizador() {
  const feed = feedDesdeEnv();
  let autoUpdater = null;
  if (feed) {
    try {
      ({ autoUpdater } = require("electron-updater"));
    } catch {
      autoUpdater = null;
    }
  }
  updateManager = new UpdateManager({
    feed,
    autoUpdater,
    appIsPackaged: app.isPackaged,
    onNotify: (aviso) => {
      if (aviso?.kind === "available") {
        notificar(aviso.title, aviso.body, () => abrirAjustes());
        return;
      }
      if (aviso?.kind === "ready") {
        const reiniciarEInstalar = () => {
          if (updateManager?.install() !== true) abrirAjustes();
        };
        notificar(aviso.title, aviso.body, reiniciarEInstalar, {
          actions: [{ type: "button", text: "Reiniciar e instalar" }],
          onAction: reiniciarEInstalar
        });
      }
    },
    onStatus: (estado) => {const __ctx = contextoActual();
      if (__ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
        __ctx.shellView.webContents.send("updates:update", estado);
      }
    }
  });
  updateManager.scheduleAutoCheck();
  return updateManager;
}

function abrirEnTab(url, privada = false) {
  const tab = crearTab(url, privada);
  activarTab(tab.id);
  return tab.id;
}

/**
 * Traducción con disclosure HITL: Juxy no tiene traductor propio todavía, así
 * que el usuario confirma antes de enviar la URL a un servicio externo (Google
 * Translate). Nunca se envía la URL en silencio.
 */
function traducirPagina() {const __ctx = contextoActual();
  const t = tabActiva();
  if (!t) return;
  let destino;
  try {
    const u = new URL(t.url);
    const host = u.hostname.replace(/\./g, "-");
    destino = `https://${host}.translate.goog${u.pathname}${u.search ? `${u.search}&` : "?"}_x_tr_sl=auto&_x_tr_tl=es&_x_tr_hl=es`;
  } catch {
    destino = `https://translate.google.com/?sl=auto&tl=es&text=${encodeURIComponent(t.url)}&op=translate`;
  }
  void dialog.
  showMessageBox(__ctx.win, {
    type: "question",
    title: "Traducción externa",
    message: "¿Abrir esta página en un traductor externo?",
    detail: "La traducción usa un servicio externo de Google y envía la URL fuera de Juxy. JUXA no procesa ni conserva el contenido.",
    buttons: ["Abrir traductor", "Cancelar"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }).
  then(({ response }) => {
    if (response === 0) abrirEnTab(destino);
  }).
  catch(() => {});
}

/**
 * Modo lectura: extrae el artículo de la página activa (heurística propia,
 * clean-room) y lo muestra como overlay del shell. La página original sigue
 * abierta en su pestaña; el modo lectura no navega ni persiste nada.
 */
async function abrirModoLectura() {const __ctx = contextoActual();
  const tab = tabActiva();
  if (!tab || !__ctx.shellView || __ctx.shellView.webContents.isDestroyed()) return;
  const url = tab.url || "";
  __ctx.panelKind = "reader";
  actualizarBounds();
  if (!/^https?:\/\//i.test(url)) {
    __ctx.shellView.webContents.send("reader:show", { titulo: "", autor: "", html: "", texto: "", host: "", url, noDisponible: true });
    return;
  }
  try {
    const html = await tab.view.webContents.executeJavaScript("document.documentElement.outerHTML");
    const articulo = extraerArticuloLector(String(html || ""), { url });
    if (!articulo.texto) {
      __ctx.shellView.webContents.send("reader:show", { ...articulo, sinContenido: true });
      return;
    }
    __ctx.shellView.webContents.send("reader:show", articulo);
  } catch {
    __ctx.shellView.webContents.send("reader:show", { titulo: "", autor: "", html: "", texto: "", host: "", url, error: true });
  }
}

function descargarVideoPagina() {
  const t = tabActiva();
  if (!t) return false;
  const dominio = (u) => {try {return new URL(String(u)).hostname.replace(/^www\./, "");} catch {return "";}};
  t.view.webContents.executeJavaScript(
    `(() => { const v = document.querySelector("video"); return v ? (v.currentSrc || v.src || "") : ""; })()`
  ).then((src) => {
    if (!src || !/^https?:/i.test(src)) return;
    if (!permiteDescargaVideo({ drm: false, mismoOrigen: dominio(src) === dominio(t.url) })) return;
    session.fromPartition(PARTITION).downloadURL(src);
  }).catch(() => {});
  return true;
}

function mostrarVpn() {const __ctx = contextoActual();
  const plan = "free";
  const l = limiteVpn(plan);
  try {
    dialog.showMessageBox(__ctx.win, {
      type: "info",
      title: "VPN Juxy",
      message: `VPN · plan ${plan}: ${l.gbMes === Infinity ? "ilimitado" : l.gbMes + " GB/mes"}`,
      detail: "Infra: WireGuard en Hetzner (compartido). Conéctalo desde Ajustes tras activar tu plan. Free = 1 GB/mes; Pro = 100 GB; Business = ilimitado.",
      buttons: ["Entendido"]
    });
  } catch {/* sin ventana */}
}

function guardarWorkspaceActual(nombre) {const __ctx = contextoActual();
  if (!workspacesStore) return false;
  const tabsAct = [...__ctx.tabs.values()].map((t) => t.url).filter((u) => /^https?:|^file:/i.test(u));
  const id = "ws_" + Date.now().toString(36);
  return Boolean(workspacesStore.guardarWorkspace(id, String(nombre || "Workspace"), tabsAct));
}
function cargarWorkspace(id) {
  const ws = workspacesStore?.list().find((w) => w.id === id);
  if (!ws) return false;
  for (const url of ws.tabs) void abrirEnTab(url);
  workspacesStore.activar(id);
  return true;
}

/**
 * Menú del botón ⋮ del chrome. Es nativo a propósito: el shell vive en un
 * WebContentsView de altura limitada y un dropdown HTML quedaría detrás de la
 * página. El menú nativo flota sobre el contenido y conserva el foco.
 */
function abrirMenuJuxy() {const __ctx = contextoActual();
  if (!__ctx.win) return;
  const menu = Menu.buildFromTemplate([
  // ── Pestañas / ventana ──
  { label: "Nueva ventana", accelerator: "CmdOrCtrl+N", click: () => crearNuevaVentanaPrincipal() },
  { label: "Nueva pestaña", accelerator: "CmdOrCtrl+T", click: () => abrirEnTab(START_URL) },
  { label: "Nueva pestaña de incógnito", accelerator: "CmdOrCtrl+Shift+N", click: () => abrirEnTab(START_URL, true) },
  { label: "Nueva ventana de incógnito", click: () => {crearVentanaPrivada();} },
  { type: "separator" },
  // ── Historial / favoritos / descargas ──
  { label: "Historial", click: () => mostrarPanel("history") },
  { label: "Favoritos", click: () => mostrarPanel("favorites") },
  { label: "Descargas", click: () => mostrarPanel("downloads") },
  { label: "DevTools", accelerator: "CmdOrCtrl+Alt+I", click: () => {const t = tabActiva();t?.view.webContents.openDevTools({ mode: "detach" });} },
  { type: "separator" },
  // ── Herramientas de página ──
  { label: "Buscar en página", accelerator: "CmdOrCtrl+F", click: () => {const __ctx = contextoActual();return __ctx.shellView?.webContents.send("find:open");} },
  { label: "Imprimir…", accelerator: "CmdOrCtrl+P", click: () => tabActiva()?.view.webContents.print({}) },
  {
    label: "Zoom",
    submenu: [
    { label: "Acercar", accelerator: "CmdOrCtrl+Plus", click: () => ajustarZoom(0.5) },
    { label: "Alejar", accelerator: "CmdOrCtrl+-", click: () => ajustarZoom(-0.5) },
    { label: "Tamaño real", accelerator: "CmdOrCtrl+0", click: () => ajustarZoom("reset") }]

  },
  {
    label: "Más herramientas",
    submenu: [
    { label: "Guardar página…", accelerator: "CmdOrCtrl+S", click: () => {const t = tabActiva();if (t) void t.view.webContents.savePage(path.join(app.getPath("downloads"), `${(t.title || "pagina").replace(/[^a-z0-9-_ ]/gi, "").slice(0, 60) || "pagina"}.html`), "HTMLComplete");} },
    { label: "Capturar página…", accelerator: "CmdOrCtrl+Shift+S", click: () => void capturarPagina() },
    { label: "Picture-in-picture", click: () => void activarPiP() },
    { label: "Modo lectura", click: () => void abrirModoLectura() },
    { label: "Traducir página (servicio externo)…", click: traducirPagina },
    { label: "Copiar vínculo", click: () => {const t = tabActiva();if (t) clipboard.writeText(t.url);} },
    { label: "Compartir QR", click: () => {const __ctx = contextoActual();return __ctx.shellView?.webContents.send("qr:open");} }]

  },
  { type: "separator" },
  // ── Apariencia / organización ──
  {
    label: "Apariencia",
    submenu: [
    { label: "Forzar modo oscuro en sitios", type: "checkbox", checked: forzarOscuroSitios, click: () => alternarDarkForzado() },
    { label: "Pestañas verticales", type: "checkbox", checked: tabsVerticales, click: () => alternarTabsVerticales() },
    { label: "Densidad compacta", type: "checkbox", checked: densidadCompacta, click: () => alternarDensidad() },
    { label: "Split view", type: "checkbox", checked: Boolean(__ctx.splitViewId), click: () => alternarSplitView() },
    { label: "Web panel", type: "checkbox", checked: Boolean(__ctx.webPanelView), click: () => alternarWebPanel() }]

  },
  {
    label: "Agrupar pestaña",
    submenu: [
    ...Object.entries(GRUPOS_TAB).map(([nombre, color]) => ({
      label: nombre.charAt(0).toUpperCase() + nombre.slice(1),
      click: () => {
        const t = tabActiva();
        if (!t) return;
        t.grupo = nombre;
        void color;
        enviarTabs();
      }
    })),
    { type: "separator" },
    { label: "Quitar grupo", click: () => {const t = tabActiva();if (t) {t.grupo = null;enviarTabs();}} }]

  },
  {
    label: "Workspaces",
    submenu: [
    { label: "Guardar pestañas actuales", click: () => guardarWorkspaceActual(`Workspace ${(workspacesStore?.list().length || 0) + 1}`) },
    ...(workspacesStore?.list() || []).map((w) => ({ label: `${w.nombre} · ${w.tabs.length}`, click: () => cargarWorkspace(w.id) }))]

  },
  {
    label: "Extensiones",
    submenu: [
    { label: "Marketplace de extensiones…", click: abrirMarketplace },
    { label: "Gestionar extensiones…", click: abrirAjustes },
    { type: "separator" },
    { label: "Instalar desde carpeta…", click: () => void instalarExtensionDesdeCarpeta() },
    { label: "Instalar desde ZIP…", click: () => void instalarExtensionDesdeZip() }]

  },
  { type: "separator" },
  // ── Cuenta y servicios JUXA ──
  { label: "Iniciar sesión en JXMail", click: () => abrirEnTab(JXMAIL_URL) },
  { label: "Cuenta y sesiones…", click: abrirAjustes },
  { label: "Abrir JUXA", click: () => abrirEnTab("https://juxa.io") },
  { label: "Abrir Harness", click: () => abrirEnTab(HARNESS_URL) },
  { type: "separator" },
  // ── Ajustes e info ──
  { label: "Archivos locales…", click: abrirAjustes },
  { label: "Tareas programadas…", click: abrirAjustes },
  { label: "ID de dispositivo…", click: mostrarIdDispositivo },
  { label: "Ajustes…", accelerator: "CmdOrCtrl+,", click: abrirAjustes },
  { label: "Acerca de Juxy", click: mostrarAcercaDe },
  { type: "separator" },
  { label: "Juxy by JUXA", enabled: false }]
  );
  try {
    menu.popup({ window: __ctx.win });
  } catch {
    menu.popup();
  }
}

function construirMenu() {
  const esMac = process.platform === "darwin";
  const about = mostrarAcercaDe;

  const template = [
  ...(esMac ?
  [
  {
    label: app.name,
    submenu: [
    { label: "Acerca de Juxy by JUXA", click: about },
    { label: "Ajustes…", accelerator: "Cmd+,", click: abrirAjustes },
    { type: "separator" },
    { role: "services" },
    { type: "separator" },
    { role: "hide" },
    { role: "hideOthers" },
    { role: "unhide" },
    { type: "separator" },
    { role: "quit" }]

  }] :

  []),
  {
    label: "Archivo",
    submenu: [
    {
      label: "Nueva ventana",
      accelerator: "CmdOrCtrl+N",
      click: () => {crearNuevaVentanaPrincipal();}
    },
    {
      label: "Nueva pestaña",
      accelerator: "CmdOrCtrl+T",
      click: () => {
        const t = crearTab(START_URL);
        activarTab(t.id);
      }
    },
    {
      label: "Nueva ventana de incógnito",
      accelerator: "CmdOrCtrl+Shift+N",
      click: () => {crearVentanaPrivada();}
    },
    {
      label: "Reabrir pestaña cerrada",
      accelerator: "CmdOrCtrl+Shift+T",
      click: reabrirTabCerrada
    },
    {
      label: "Cerrar pestaña",
      accelerator: "CmdOrCtrl+W",
      click: () => {const __ctx = contextoActual();
        if (__ctx.activeId) cerrarTab(__ctx.activeId);
      }
    },
    { label: "Abrir ubicación", accelerator: "CmdOrCtrl+L", click: enfocarOmnibox },
    { type: "separator" },
    { label: "Ajustes…", accelerator: "CmdOrCtrl+,", click: abrirAjustes },
    { type: "separator" },
    { role: "close" },
    ...(!esMac ? [{ type: "separator" }, { role: "quit", label: "Salir" }] : [])]

  },
  {
    label: "Editar",
    submenu: [
    { role: "undo" },
    { role: "redo" },
    { type: "separator" },
    { role: "cut" },
    { role: "copy" },
    { role: "paste" },
    { role: "selectAll" }]

  },
  {
    label: "Ver",
    submenu: [
    {
      label: "Recargar",
      accelerator: "CmdOrCtrl+R",
      click: () => tabActiva()?.view.webContents.reload()
    },
    {
      label: "Ir atrás",
      accelerator: "CmdOrCtrl+[",
      click: () => {
        const nav = tabActiva()?.view.webContents.navigationHistory;
        if (nav?.canGoBack()) nav.goBack();
      }
    },
    {
      label: "Ir adelante",
      accelerator: "CmdOrCtrl+]",
      click: () => {
        const nav = tabActiva()?.view.webContents.navigationHistory;
        if (nav?.canGoForward()) nav.goForward();
      }
    },
    { type: "separator" },
    { role: "zoomIn" },
    { role: "zoomOut" },
    { role: "resetZoom" },
    { type: "separator" },
    { role: "togglefullscreen" }]

  },
  {
    label: "Historial",
    submenu: [
    { label: "Inicio", accelerator: "CmdOrCtrl+Shift+H", click: irAInicio },
    { label: "Mostrar historial", click: () => mostrarPanel("history") },
    { label: "Mostrar favoritos", click: () => mostrarPanel("favorites") },
    { label: "Mostrar descargas", click: () => mostrarPanel("downloads") }]

  },
  {
    label: "Herramientas",
    submenu: [
    { label: "Buscar en Juxy", accelerator: "CmdOrCtrl+K", click: () => {const t = crearTab(SEARCH_PAGE_URL);activarTab(t.id);} },
    { label: "Juxy Safe", click: () => shell.openExternal("https://juxa.io/barry/seguridad") },
    { type: "separator" },
    { role: "toggleDevTools" }]

  },
  {
    label: "Extensiones",
    submenu: [
    { label: "Marketplace de extensiones…", click: abrirMarketplace },
    { label: "Gestionar extensiones…", click: abrirAjustes },
    { type: "separator" },
    { label: "Instalar desde carpeta…", click: () => void instalarExtensionDesdeCarpeta() },
    { label: "Instalar desde ZIP…", click: () => void instalarExtensionDesdeZip() }]

  },
  {
    label: "Ventana",
    submenu: [
    { role: "minimize" },
    { role: "zoom" },
    ...(esMac ? [{ role: "front" }] : []),
    { type: "separator" },
    { role: "close" }]

  },
  {
    label: "Ayuda",
    submenu: [
    { label: "Guía de Juxy", click: () => shell.openExternal("https://docs.juxa.io") },
    { label: "Reportar un problema", click: () => shell.openExternal("https://github.com/Juxa-Mx-Dev/juxa-barry/issues") },
    { label: "ID de dispositivo…", click: mostrarIdDispositivo },
    { type: "separator" },
    { label: "Acerca de Juxy by JUXA", click: about },
    { label: "JUXA", click: () => shell.openExternal("https://juxa.io") }]

  }];


  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Bloqueo de subrecursos (ads/trackers) en la partición del navegador.
// Solo cancela subrecursos; la navegación del frame principal la decide
// safe-browsing en will-navigate. Lista propia, clean-room, sin red.
function registrarAdblock() {
  try {
    const ses = session.fromPartition(PARTITION);
    ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (detalles, callback) => {
      if (detalles.resourceType === "mainFrame") {
        callback({});
        return;
      }
      const resultado = evaluarSubrecursoAd(detalles.url);
      callback(resultado.bloqueado ? { cancel: true } : {});
    });
  } catch {

    /* webRequest best-effort: si falla, navega sin bloqueo de subrecursos */}
}

// Anti-fingerprinting: estandariza el UA y filtra cabeceras que delatan navegador.
function registrarAntiFingerprint() {
  try {
    const ses = session.fromPartition(PARTITION);
    ses.setUserAgent(String(ses.getUserAgent() || "").replace(/\s*Juxy\/[\d.]+/i, "").trim());
    ses.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (detalles, callback) => {
      callback({ requestHeaders: cabecerasFiltradas(detalles.requestHeaders) });
    });
  } catch {

    /* best-effort: si falla, navega sin anti-fingerprint */}
}

function boundsValidos(bounds) {
  if (!bounds || typeof bounds !== "object") return false;
  const { x, y, width, height } = bounds;
  if (![x, y, width, height].every((n) => Number.isFinite(n))) return false;
  if (width < 900 || height < 600) return false;
  return screen.getAllDisplays().some((display) => {
    const a = display.workArea;
    const ix = Math.max(0, Math.min(x + width, a.x + a.width) - Math.max(x, a.x));
    const iy = Math.max(0, Math.min(y + height, a.y + a.height) - Math.max(y, a.y));
    return ix * iy > width * height * 0.25;
  });
}

function boundsGuardados() {
  try {
    const archivo = path.join(app.getPath("userData"), "window-bounds.json");
    const data = JSON.parse(fs.readFileSync(archivo, "utf8"));
    return boundsValidos(data?.main) ? data.main : null;
  } catch {
    return null;
  }
}

function guardarBoundsVentana() {const __ctx = contextoActual();
  if (!__ctx.win) return;
  try {
    const archivo = path.join(app.getPath("userData"), "window-bounds.json");
    const temporal = `${archivo}.tmp`;
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    fs.writeFileSync(temporal, JSON.stringify({ main: __ctx.win.getBounds() }, null, 2), "utf8");
    fs.renameSync(temporal, archivo);
  } catch {/* bounds best-effort */}
}

// Ventanas auxiliares (incógnito/marketplace): la primera ocupa 78% del área
// útil y las siguientes se reducen y escalonan, como ventanas secundarias.
function boundsAuxiliares(ratioBase = 0.78) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const indice = ventanasAuxiliares.size;
  const ratios = [0.78, 0.72, 0.66];
  const ratio = ratios[Math.min(indice, ratios.length - 1)] || ratioBase;
  const width = Math.max(900, Math.round(area.width * ratio));
  const height = Math.max(620, Math.round(area.height * ratio));
  const offset = 28 * indice;
  const x = Math.min(area.x + area.width - width, area.x + Math.round((area.width - width) / 2) + offset);
  const y = Math.min(area.y + area.height - height, area.y + Math.round((area.height - height) / 2) + offset);
  return { x, y, width, height };
}

function boundsNuevaVentanaPrincipal() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const principales = [...contextosVentana].filter((ctx) => !ctx.auxiliar).length;
  const ratios = [0.78, 0.72, 0.66];
  const ratio = ratios[Math.min(Math.max(0, principales - 1), ratios.length - 1)] || 0.78;
  const width = Math.max(900, Math.round(area.width * ratio));
  const height = Math.max(620, Math.round(area.height * ratio));
  const offset = 28 * Math.max(0, principales - 1);
  const x = Math.min(area.x + area.width - width, area.x + Math.round((area.width - width) / 2) + offset);
  const y = Math.min(area.y + area.height - height, area.y + Math.round((area.height - height) / 2) + offset);
  return { x, y, width, height };
}

function crearVentanaPrincipal({ primera = false, nueva = false, restaurar = null } = {}) {
  if (primera && contextoPrincipal && !contextoPrincipal.win) {
    contextosVentana.delete(contextoPrincipal);
    contextoPrincipal = null;
  }
  const ctx = crearContextoVentana();
  ctx.principal = Boolean(primera || !contextoPrincipal);
  contextosVentana.add(ctx);
  if (!contextoPrincipal) contextoPrincipal = ctx;
  contextoFoco = ctx;
  contextoMenu = ctx;
  return alsContexto.run(ctx, () => crearVentana({ primera: ctx.principal, nueva, restaurar }));
}
function crearNuevaVentanaPrincipal() {
  return crearVentanaPrincipal({ primera: false, nueva: true });
}

// Restaura las ventanas principales persistidas entre reinicios: la primera
// pasa a ser la principal y las siguientes, principales secundarias (cada una
// con sus tabs, pestaña activa y bounds). Incógnito/marketplace no se restauran.
function restaurarVentanas() {
  const ventanas = leerVentanas();
  if (!ventanas || !ventanas.length) {
    crearVentanaPrincipal({ primera: true });
    return;
  }
  ventanas.forEach((v, i) => {
    crearVentanaPrincipal({ primera: i === 0, restaurar: v });
  });
}

function crearVentanaPrivada() {
  if (!app.isReady()) return null;
  const bounds = boundsAuxiliares();
  const privada = new BaseWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    title: "Juxy · Incógnito",
    icon: iconoJuxy(512)
  });
  ventanasAuxiliares.add(privada);
  const ctxPrivada = crearContextoVentana();
  ctxPrivada.win = privada;
  ctxPrivada.principal = false;
  ctxPrivada.auxiliar = true;
  contextosVentana.add(ctxPrivada);
  privada.on("focus", () => { contextoFoco = ctxPrivada; });
  privada.on("closed", () => {
    ventanasAuxiliares.delete(privada);
    contextosVentana.delete(ctxPrivada);
    if (contextoFoco === ctxPrivada) {
      contextoFoco = contextoPrincipal && contextoPrincipal !== ctxPrivada ? contextoPrincipal : null;
    }
  });
  const view = new WebContentsView({
    webPreferences: {
      partition: "incognito",
      preload: path.join(__dirname, "renderer", "start-preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  privada.contentView.addChildView(view);
  vistasPrivadas.add(view.webContents.id);
  view.webContents.on("destroyed", () => vistasPrivadas.delete(view.webContents.id));
  const tabPrivada = {
    id: `tab_${++seq}`,
    url: START_URL,
    title: "Nueva pestaña",
    view,
    privada: true,
    favicon: "",
    extensionCss: new Map(),
    extensionWorlds: new Map(),
  };
  ctxPrivada.tabs.set(tabPrivada.id, tabPrivada);
  ctxPrivada.activeId = tabPrivada.id;
  registrarSenderContexto(view.webContents, ctxPrivada);
  view.webContents.loadURL(START_URL);
  const ajustar = () => {
    const [width, height] = privada.getContentSize();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  privada.on("resize", ajustar);
  ajustar();
  return privada;
}

function crearVentana(opciones = {}) {const __ctx = contextoActual();
  __ctx.principal = Boolean(opciones.primera) || Boolean(__ctx.principal);
  // Ventana amplia y centrada (Chrome-like): ~92% del área útil de la pantalla.
  const workArea = screen.getPrimaryDisplay().workArea;
  const anchoInicial = Math.max(1024, Math.round(workArea.width * 0.92));
  const altoInicial = Math.max(680, Math.round(workArea.height * 0.92));
  // Bounds restaurados de la sesión multi-ventana (validados contra pantalla).
  const restaurado = opciones.restaurar && boundsValidos(opciones.restaurar.bounds) ? opciones.restaurar.bounds : null;
  const guardado = (opciones.nueva || opciones.restaurar) ? null : boundsGuardados();
  const bounds = restaurado || guardado || (opciones.nueva
    ? boundsNuevaVentanaPrincipal()
    : {
      width: anchoInicial,
      height: altoInicial,
      x: Math.round(workArea.x + (workArea.width - anchoInicial) / 2),
      y: Math.round(workArea.y + (workArea.height - altoInicial) / 2),
    });
  __ctx.win = new BaseWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    title: "Juxy by JUXA",
    icon: iconoJuxy(512),
    backgroundColor: colorFondoApp(),
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 14, y: 16 }
  });

  __ctx.shellView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  __ctx.win.contentView.addChildView(__ctx.shellView);
  registrarSenderContexto(__ctx.shellView.webContents, __ctx);
  __ctx.win.on("focus", () => { contextoFoco = __ctx; contextoMenu = __ctx; });

  // Ctrl/Cmd+Tab cambia de pestaña; Ctrl/Cmd+Shift+Tab va atrás.
  __ctx.shellView.webContents.on("before-input-event", enContexto(__ctx, (evento, input) => {const __ctx = contextoActual();
    // Buscar en pestañas (Cmd/Ctrl+Shift+A), como Chrome.
    if (input.type === "keyDown" && (input.control || input.meta) && input.shift && String(input.key).toLowerCase() === "a") {
      evento.preventDefault();
      __ctx.shellView.webContents.send("tabs:search");
      return;
    }
    // Cambiar de pestaña con Cmd/Ctrl+1..9 (paridad Chrome/DDG).
    if (input.type === "keyDown" && (input.control || input.meta) && !input.alt) {
      const indice = indiceTab(input.code || input.key, __ctx.tabs.size);
      if (indice >= 0) {
        evento.preventDefault();
        const ids = [...__ctx.tabs.keys()];
        if (ids[indice]) activarTab(ids[indice]);
        return;
      }
    }
    if (input.type !== "keyDown" || input.key !== "Tab") return;
    if (!(input.control || input.meta)) return;
    evento.preventDefault();
    const lista = [...__ctx.tabs.keys()];
    if (lista.length < 2) return;
    const indice = lista.indexOf(__ctx.activeId);
    const paso = input.shift ? -1 : 1;
    const siguiente = lista[(indice + paso + lista.length) % lista.length];
    if (siguiente) activarTab(siguiente);
  }));

  __ctx.shellView.webContents.loadFile(path.join(__dirname, "renderer", "index.html"));
  __ctx.shellView.webContents.on("did-finish-load", enContexto(__ctx, () => {const __ctx = contextoActual();
    __ctx.omniboxAbierto = false;
    actualizarBounds();
  }));

  let timerBounds = null;
  const programarGuardarBounds = () => {
    if (timerBounds) clearTimeout(timerBounds);
    timerBounds = setTimeout(guardarBoundsVentana, 250);
  };
  __ctx.win.on("resize", enContexto(__ctx, actualizarBounds));
  __ctx.win.on("resize", enContexto(__ctx, programarGuardarBounds));
  __ctx.win.on("move", enContexto(__ctx, programarGuardarBounds));
  __ctx.win.on("hide", enContexto(__ctx, guardarBoundsVentana));
  __ctx.win.on("close", enContexto(__ctx, (evento) => {const __ctx = contextoActual();
    // La ventana principal se oculta a bandeja; las secundarias cierran de verdad.
    if (!__ctx.principal || saliendo || !tray) return;
    if (!ES_MAC && !ES_WIN) return;
    evento.preventDefault();
    __ctx.win.hide();
  }));
  __ctx.win.on("closed", enContexto(__ctx, () => {const __ctx = contextoActual();
    const ctxCerrado = __ctx;
    for (const tab of ctxCerrado.tabs.values()) {
      try { tab.view.webContents.close(); } catch { /* ya cerrada */ }
    }
    ctxCerrado.tabs.clear();
    try { ctxCerrado.shellView?.webContents.close(); } catch { /* ya cerrada */ }
    ctxCerrado.win = null;
    ctxCerrado.shellView = null;
    ocultarPreviewTab();
    contextosVentana.delete(ctxCerrado);
    if (contextoFoco === ctxCerrado) {
      contextoFoco = contextoPrincipal && contextoPrincipal !== ctxCerrado ? contextoPrincipal : null;
    }
    if (contextoPrincipal === ctxCerrado) {
      contextoPrincipal = [...contextosVentana][0] || null;
    }
    // Cierre normal (no quit): re-persiste para reflejar la ventana cerrada.
    // En quit, la sesión autoritativa ya se guardó en before-quit con todas.
    if (!saliendo) guardarSesion();
  }));

  const perfilActivo = profileStore?.active()?.id || "principal";
  if (!settingsStore) {
    historyStore = new HistoryStore(path.join(app.getPath("userData"), `history-${perfilActivo}.json`));
    settingsStore = new SettingsStore(path.join(app.getPath("userData"), `settings-${perfilActivo}.json`));
    bookmarksStore = new BookmarksStore(path.join(app.getPath("userData"), `bookmarks-${perfilActivo}.json`));
    notesStore = new NotesStore(path.join(app.getPath("userData"), `notes-${perfilActivo}.json`));
    namedSessionsStore = new NamedSessionsStore(path.join(app.getPath("userData"), `named-sessions-${perfilActivo}.json`));
    mediaHistoryStore = new MediaHistoryStore(path.join(app.getPath("userData"), `media-history-${perfilActivo}.json`));
    workspacesStore = new WorkspacesStore(path.join(app.getPath("userData"), `workspaces-${perfilActivo}.json`));
    cwvStore = new CWVStore(path.join(app.getPath("userData"), `cwv-${perfilActivo}.json`));
    const customGuardado = settingsStore.get("customSearch", null);
    const customValido = customGuardado ? motorPersonalizadoValido(customGuardado.name, customGuardado.template) : null;
    if (customValido) {
      customSearch = customValido;
      SEARCH_ENGINES.custom = customValido.template;
    }
    const motorGuardado = settingsStore.get("searchEngine", "barry");
    searchEngine = Object.prototype.hasOwnProperty.call(SEARCH_ENGINES, motorGuardado) ? motorGuardado : "barry";
    if (searchEngine === "custom" && !customSearch) searchEngine = "barry";
    searchTemplate = SEARCH_ENGINES[searchEngine] || "";
    registrarDescargas();
    construirMenu();
  }
  if (opciones.restaurar) {
    restaurarTabsDeSesion(__ctx, opciones.restaurar);
    actualizarBounds();
    return;
  }
  if (opciones.nueva) {
    activarTab(crearTab(START_URL).id);
    return;
  }
  const sesion = leerSesion();
  restaurarTabsDeSesion(__ctx, sesion);
  actualizarBounds();
  // Ventana adaptativa: 92% del área útil o los bounds restaurados. Las
  // ventanas auxiliares (incógnito/marketplace) abren más pequeñas y en cascada.
}

let previewTabWin = null;
let previewTabSolicitud = 0;
function ocultarPreviewTab() {
  if (previewTabWin && !previewTabWin.isDestroyed()) previewTabWin.hide();
}
function htmlPreviewTab(tab, dataUrl) {
  const esc = (v) => String(v || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let host = tab.url || "";
  try { host = new URL(tab.url).hostname.replace(/^www\./, ""); } catch { /* url */ }
  const dark = nativeTheme.shouldUseDarkColors;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:transparent;overflow:hidden;font-family:Inter,"SF Pro Text",system-ui,sans-serif}
    .card{box-sizing:border-box;width:100%;border-radius:12px;border:1px solid ${dark ? "#3a3631" : "#ded8cd"};background:${dark ? "#211f1d" : "#ffffff"};box-shadow:0 18px 44px -22px rgba(0,0,0,.65);overflow:hidden}
    img{display:block;width:100%;height:180px;object-fit:cover;background:${dark ? "#171615" : "#f4f1ec"}}
    .meta{padding:9px 11px 11px}.t{font-size:12.5px;font-weight:650;color:${dark ? "#f5f2ee" : "#17150f"};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .u{font-size:10.5px;color:${dark ? "#aaa399" : "#6a645b"};margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  </style></head><body><div class="card"><img src="${dataUrl}" alt=""><div class="meta"><div class="t">${esc(tab.title || "Nueva pestaña")}</div><div class="u">${esc(host)}</div></div></div></body></html>`;
}
ipcMain.handle("tabs:preview-show", async (_e, id, rect) => {
  const ctx = contextoActual();
  const tab = ctx.tabs.get(String(id));
  if (!tab || !tab.view?.webContents || tab.view.webContents.isDestroyed()) return false;
  const solicitud = ++previewTabSolicitud;
  try {
    const imagen = await tab.view.webContents.capturePage();
    if (solicitud !== previewTabSolicitud || !imagen || imagen.isEmpty()) return false;
    const mini = imagen.resize({ width: 340, quality: "good" });
    const html = htmlPreviewTab(tab, mini.toDataURL());
    if (!previewTabWin || previewTabWin.isDestroyed()) {
      previewTabWin = new BrowserWindow({
        width: 340,
        height: 246,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        focusable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: true,
        show: false,
        autoHideMenuBar: true,
        backgroundColor: "#00000000",
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      previewTabWin.setIgnoreMouseEvents(true, { forward: true });
      previewTabWin.setAlwaysOnTop(true, "pop-up-menu");
    }
    await previewTabWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    if (solicitud !== previewTabSolicitud) return false;
    const bounds = ctx.win?.getBounds?.();
    const r = rect || {};
    if (bounds) {
      const area = screen.getDisplayNearestPoint({ x: bounds.x + 10, y: bounds.y + 10 }).workArea;
      const x = Math.max(area.x + 8, Math.min(area.x + area.width - 348, bounds.x + Number(r.left || 0)));
      const y = Math.max(area.y + 8, Math.min(area.y + area.height - 254, bounds.y + Number(r.bottom || 90) + 8));
      previewTabWin.setPosition(Math.round(x), Math.round(y), false);
    }
    previewTabWin.showInactive();
    return true;
  } catch { return false; }
});
ipcMain.handle("tabs:preview-hide", () => { ocultarPreviewTab(); return true; });

ipcMain.handle("tabs:list", () => {const __ctx = contextoActual();return {
    activeId: __ctx.activeId,
    tabs: [...__ctx.tabs.values()].map(tabPublico)
  };});

ipcMain.handle("tabs:new", (_e, url = START_URL) => {
  const tab = crearTab(url);
  activarTab(tab.id);
  return tab.id;
});

ipcMain.handle("tabs:reopen", () => reabrirTabCerrada());

// Descargas: pausar/reanudar por id (Electron DownloadItem).
ipcMain.handle("downloads:pause", (_e, id) => {
  const item = downloadItems.get(id);
  if (!item) return false;
  try {item.pause();} catch {return false;}
  const entrada = downloads.find((d) => d.id === id);
  if (entrada) entrada.status = "paused";
  enviarPanel();
  return true;
});

ipcMain.handle("downloads:resume", (_e, id) => {
  const item = downloadItems.get(id);
  if (!item || !item.canResume()) return false;
  try {item.resume();} catch {return false;}
  const entrada = downloads.find((d) => d.id === id);
  if (entrada) entrada.status = "downloading";
  enviarPanel();
  return true;
});

// Acciones de la bandeja de descargas: abrir, mostrar en carpeta, cancelar y
// quitar del listado (Chrome/DDG tienen estas tres superficies).
ipcMain.handle("downloads:open", async (_e, id) => {
  const entrada = downloads.find((d) => d.id === id);
  if (!entrada?.path) return false;
  try {
    const error = await shell.openPath(entrada.path);
    return !error;
  } catch {
    return false;
  }
});
ipcMain.handle("downloads:show", (_e, id) => {
  const entrada = downloads.find((d) => d.id === id);
  if (!entrada?.path) return false;
  try {
    shell.showItemInFolder(entrada.path);
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle("downloads:cancel", (_e, id) => {
  const item = downloadItems.get(id);
  if (item) {
    try {item.cancel();} catch {/* ya terminó */}
  }
  const entrada = downloads.find((d) => d.id === id);
  if (entrada && (entrada.status === "downloading" || entrada.status === "paused")) {
    entrada.status = "cancelled";
  }
  enviarPanel();
  return true;
});
ipcMain.handle("downloads:remove", (_e, id) => {const __ctx = contextoActual();
  const item = downloadItems.get(id);
  if (item) {
    try {item.cancel();} catch {/* ya terminó */}
    downloadItems.delete(id);
  }
  const indice = downloads.findIndex((d) => d.id === id);
  if (indice >= 0) downloads.splice(indice, 1);
  if (__ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
    __ctx.shellView.webContents.send("downloads:update", downloads);
  }
  enviarPanel();
  return true;
});

ipcMain.handle("tabs:mute", (_e, id) => {const __ctx = contextoActual();
  const tab = __ctx.tabs.get(id);
  if (!tab) return null;
  const silenciado = !tab.view.webContents.isAudioMuted();
  tab.view.webContents.setAudioMuted(silenciado);
  enviarTabs();
  return silenciado;
});

ipcMain.handle("tabs:duplicate", (_e, id) => {const __ctx = contextoActual();
  const tab = __ctx.tabs.get(id);
  if (!tab) return null;
  const nueva = crearTab(tab.url, Boolean(tab.privada));
  activarTab(nueva.id);
  return nueva.id;
});

ipcMain.handle("tabs:pin", (_e, id) => {const __ctx = contextoActual();
  const tab = __ctx.tabs.get(id);
  if (!tab) return null;
  tab.pinned = !tab.pinned;
  enviarTabs();
  return Boolean(tab.pinned);
});

ipcMain.handle("tabs:close", (_e, id) => {
  cerrarTab(id);
  return true;
});

ipcMain.handle("tabs:activate", (_e, id) => {
  activarTab(id);
  return true;
});

ipcMain.handle("navigate", (_e, texto) => {const __ctx = contextoActual();
  const url = normalizarEntrada(texto);
  if (!url) return false;
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  if (!tab) {
    abrirEnTab(url);
    return true;
  }
  tab.url = url;
  tab.view.webContents.loadURL(url);
  enviarTabs();
  return true;
});

ipcMain.handle("back", () => {
  const tab = tabActiva();
  const wc = tab?.view?.webContents;
  if (!wc) return false;
  const nav = wc.navigationHistory;
  if (nav?.canGoBack?.()) {nav.goBack();return true;}
  if (typeof wc.canGoBack === "function" && wc.canGoBack()) {wc.goBack();return true;}
  return false;
});

ipcMain.handle("forward", () => {
  const tab = tabActiva();
  const wc = tab?.view?.webContents;
  if (!wc) return false;
  const nav = wc.navigationHistory;
  if (nav?.canGoForward?.()) {nav.goForward();return true;}
  if (typeof wc.canGoForward === "function" && wc.canGoForward()) {wc.goForward();return true;}
  return false;
});

// Gestos de ratón: ejecuta la acción mapeada por el core (detección pura
// en renderer/preload). Un gesto = una acción; sin lógica duplicada.
ipcMain.handle("gesture:accion", (_e, gesto) => {const __ctx = contextoActual();
  const accion = accionDeGesto(String(gesto || ""));
  if (!accion) return false;
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  const nav = tab?.view.webContents.navigationHistory;
  switch (accion) {
    case "atras":if (nav?.canGoBack()) nav.goBack();break;
    case "adelante":if (nav?.canGoForward()) nav.goForward();break;
    case "recargar":tab?.view.webContents.reload();break;
    case "nueva-pestana":void abrirEnTab(START_URL);break;
    case "cerrar-pestana":if (tab) cerrarTab(tab.id);break;
    default:return false;
  }
  return true;
});

// Paleta de comandos (Cmd/Ctrl+K): lista filtrada + ejecución por id.
ipcMain.handle("palette:list", async (_e, query) => {await cargarExtensiones();return filtrarAcciones(query, [...ACCIONES, ...extensionesCache]);});

ipcMain.handle("omnibox:suggest", async (_e, q) => {
  try {
    const r = await fetch(`${BARRY_SEARCH_URL}/api/v1/suggest?q=${encodeURIComponent(String(q || ""))}&limit=5`, { signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    return Array.isArray(j.sugerencias) ? j.sugerencias : [];
  } catch {return [];}
});
// Typeahead de la página de inicio (paridad Google en el nuevo tab).
ipcMain.handle("start:suggest", async (_e, q) => {
  try {
    const r = await fetch(`${BARRY_SEARCH_URL}/api/v1/suggest?q=${encodeURIComponent(String(q || ""))}&limit=6`, { signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    return Array.isArray(j.sugerencias) ? j.sugerencias : [];
  } catch {return [];}
});
function ejecutarAccion(id) {const __ctx = contextoActual();
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  const nav = tab?.view.webContents.navigationHistory;
  switch (String(id || "")) {
    case "nueva-pestana":void abrirEnTab(START_URL);return true;
    case "cerrar-pestana":if (tab) cerrarTab(tab.id);return true;
    case "recargar":tab?.view.webContents.reload();return true;
    case "atras":if (nav?.canGoBack()) nav.goBack();return true;
    case "adelante":if (nav?.canGoForward()) nav.goForward();return true;
    case "historial":mostrarPanel("history");return true;
    case "favoritos":mostrarPanel("favorites");return true;
    case "descargas":mostrarPanel("downloads");return true;
    case "ajustes":abrirAjustes();return true;
    case "modo-oscuro":alternarDarkForzado();return true;
    case "captura":void capturarPagina();return true;
    case "pip":void activarPiP();return true;
    case "buscar":__ctx.shellView?.webContents.send("find:open");return true;
    case "summarize":case "resumir":void abrirModoLectura();return true;
    default:return false;
  }
}

ipcMain.handle("palette:ejecutar", (_e, id) => {
  if (String(id).startsWith("ext:")) {void ejecutarExtension(String(id).slice(4));return true;}
  return ejecutarAccion(id);
});

ipcMain.handle("reload", () => {const __ctx = contextoActual();
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  tab?.view.webContents.reload();
  return true;
});

ipcMain.handle("stop", () => {const __ctx = contextoActual();
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  tab?.view.webContents.stop();
  return true;
});

function datosPanel() {const __ctx = contextoActual();
  return {
    kind: __ctx.panelKind,
    history: historyStore ? historyStore.list() : [],
    favorites: bookmarksStore ? bookmarksStore.list() : [],
    downloads,
    settings: { engine: searchEngine, engines: Object.keys(SEARCH_ENGINES), custom: customSearch }
  };
}

ipcMain.handle("panel:open", (_e, kind) => {const __ctx = contextoActual();
  const permitidos = new Set(["history", "downloads", "settings", "favorites"]);
  __ctx.omniboxAbierto = false;
  __ctx.panelKind = permitidos.has(kind) ? kind : "history";
  actualizarBounds();
  enviarPanel();
  return datosPanel();
});
ipcMain.handle("panel:close", () => {const __ctx = contextoActual();
  __ctx.panelKind = null;
  actualizarBounds();
  return true;
});
ipcMain.handle("panel:data", () => datosPanel());
ipcMain.handle("omnibox:set-open", (_e, abierto) => {const __ctx = contextoActual();
  const valor = abierto === true;
  if (valor === __ctx.omniboxAbierto) return true;
  __ctx.omniboxAbierto = valor;
  actualizarBounds();
  return true;
});
ipcMain.handle("menu:open", () => {
  abrirMenuJuxy();
  return true;
});
ipcMain.handle("reader:close", () => {const __ctx = contextoActual();
  if (__ctx.panelKind === "reader") {
    __ctx.panelKind = null;
    actualizarBounds();
  }
  return true;
});
ipcMain.handle("privacy:clear", async () => {const __ctx = contextoActual();
  if (!__ctx.win) return false;
  const respuesta = await dialog.showMessageBox(__ctx.win, {
    type: "warning",
    title: "Borrar datos",
    message: "¿Borrar datos de navegación de Juxy?",
    detail: "Se borrarán cookies, almacenamiento y caché de este equipo. No afecta a tu cuenta JXMail.",
    buttons: ["Cancelar", "Borrar"],
    defaultId: 0,
    cancelId: 0
  });
  if (respuesta.response !== 1) return false;
  await session.fromPartition(PARTITION).clearStorageData({
    storages: ["cookies", "cachestorage", "indexdb", "localstorage", "shadercache", "websql", "serviceworkers"]
  });
  historyStore?.clear();
  return true;
});

async function buscarEnMotor(q) {
  if (!DEEPSEEK_API_KEY) return { ok: false, error: "no_key" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const respuesta = await fetch(`${DEEPSEEK_BASE_URL}/v1/tools/search`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${DEEPSEEK_API_KEY}`,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({ query: q, count: 10, need_content: false }),
      signal: controller.signal
    });
    if (respuesta.status === 401 || respuesta.status === 403) {
      return { ok: false, error: "unauthorized" };
    }
    if (respuesta.status === 429) return { ok: false, error: "quota" };
    if (!respuesta.ok) return { ok: false, error: `http_${respuesta.status}` };
    const data = await respuesta.json();
    const raw = Array.isArray(data.results) ? data.results : [];
    const resultados = raw.map((r) => ({
      titulo: String(r.title ?? "").trim(),
      url: String(r.url ?? "").trim(),
      extracto: String(r.snippet ?? r.summary ?? "").trim(),
      resumen: String(r.summary ?? "").trim(),
      sitio: r.site_name ? String(r.site_name) : null,
      fecha: r.date ? String(r.date) : null,
      autoridad: Number.isInteger(r.authority) ? r.authority : 0,
      score: Number(r.rerank_score ?? 0) || 0
    }));
    const ranked = rankearResultados(resultados, q);
    return {
      ok: true,
      resultados: ranked.resultados,
      total: ranked.resultados.length,
      intencion: ranked.intencion,
      oficial: ranked.oficial ?? null
    };
  } catch (error) {
    return { ok: false, error: error?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

async function buscarWeb(q, count = 10, vertical = "web") {
  if (!q) return { ok: false, error: "empty" };
  const limite = Math.max(5, Math.min(20, Number(count) || 10));
  const tipo = ["web", "images", "news", "videos"].includes(vertical) ? vertical : "web";
  const claveCache = `${q.toLowerCase()}|${limite}|${tipo}`;
  const enCache = busquedasCache.get(claveCache);
  if (enCache && enCache.expira > Date.now()) return enCache.data;
  if (BARRY_SEARCH_KEY) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const respuesta = await fetch(`${BARRY_SEARCH_URL}/api/v1/search`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-barry-search-key": BARRY_SEARCH_KEY
        },
        body: JSON.stringify({ query: q, count: limite, vertical: tipo }),
        signal: controller.signal
      });
      if (respuesta.ok) {
        const data = await respuesta.json();
        const crudos = Array.isArray(data.results) ?
        data.results :
        Array.isArray(data.resultados) ?
        data.resultados :
        [];
        const ranked = rankearResultados(crudos, q);
        const resultado = {
          ok: true,
          resultados: ranked.resultados,
          total: ranked.resultados.length,
          intencion: ranked.intencion,
          oficial: ranked.oficial ?? null,
          tipos: Array.isArray(data.tipos) ? data.tipos : [],
          relacionadas: Array.isArray(data.relacionadas) ? data.relacionadas : []
        };
        busquedasCache.set(claveCache, { expira: Date.now() + BUSQUEDA_TTL_MS, data: resultado });
        return resultado;
      }
    } catch {

      /* cae al motor directo si está configurado */} finally {
      clearTimeout(timer);
    }
  }
  const resultado = await buscarEnMotor(q);
  if (resultado.ok) {
    busquedasCache.set(claveCache, { expira: Date.now() + BUSQUEDA_TTL_MS, data: resultado });
  }
  return resultado;
}

ipcMain.handle("start:web-search", async (_e, entrada) => {
  const q = String(typeof entrada === "string" ? entrada : entrada?.query ?? "").trim();
  const count = typeof entrada === "object" ? entrada?.count : 20;
  const vertical = typeof entrada === "object" ? entrada?.vertical : "web";
  if (!q) return { ok: false, error: "empty" };
  return buscarWeb(q, count, vertical);
});

ipcMain.handle("start:ia", async (_e, prompt) => {
  const texto = String(prompt ?? "").trim().slice(0, 300);
  // Paridad con la web: abrir el panel Juxy IA; desde ahí se continúa al harness.
  const url = `${BARRY_SEARCH_URL}/search/?ia=1${texto ? `&prompt=${encodeURIComponent(texto)}` : ""}`;
  const tab = crearTab(url, false);
  activarTab(tab.id);
  return true;
});

/**
 * AI Overview vía BFF del harness: la llave del motor y del modelo siguen
 * server-side. Mismo contrato que la búsqueda (`x-barry-search-key`).
 */
function categoriaDeConsulta(texto) {
  const q = String(texto || "").toLowerCase();
  if (/\b(contrato|demanda|ley|c[oó]digo|jurisprudencia|arrendamiento|despido|amparo|notar[ií]a|abogad[oa]|legal|cl[aá]usula)\b/.test(q)) return "legal";
  if (/\b(s[ií]ntomas?|enfermedad|medicamento|dosis|salud|m[eé]dic[oa]|cl[ií]nica|terapia)\b/.test(q)) return "salud";
  if (/\b(inversi[oó]n|cr[eé]dito|hipoteca|finanzas|banco|seguro|inter[eé]s|cfdi)\b/.test(q)) return "finanzas";
  if (/\b(cerca de m[ií]|notar[ií]a|ciudad|colonia|alcald[ií]a|delegaci[oó]n|near me|local)\b/.test(q)) return "local";
  if (/\b(comprar|precio|cotizaci[oó]n|contratar|reservar|suscripci[oó]n|plan)\b/.test(q)) return "transaccional";
  if (/\b(productividad|software|herramienta|automatiza|documento|crm|flujo|despacho)\b/.test(q)) return "productividad";
  return "general";
}
const CATEGORIAS_ADS_SENSIBLES = new Set(["legal", "salud", "finanzas"]);

async function overviewDesdeBff(q, fuentes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OVERVIEW_TIMEOUT_MS);
  try {
    const respuesta = await fetch(`${BARRY_SEARCH_URL}/api/v1/overview`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-barry-search-key": BARRY_SEARCH_KEY
      },
      body: JSON.stringify({ query: q, fuentes }),
      signal: controller.signal
    });
    if (respuesta.status === 401 || respuesta.status === 403) {
      return { ok: false, error: "unauthorized" };
    }
    if (respuesta.status === 429) return { ok: false, error: "quota" };
    if (!respuesta.ok) return { ok: false, error: `http_${respuesta.status}` };
    const data = await respuesta.json();
    const overview = limpiarOverview(data?.overview);
    if (!overview) return { ok: false, error: "empty" };
    return {
      ok: true,
      overview,
      citas: Array.isArray(data?.citas) ? data.citas : [],
      pendiente: data?.pendiente === true,
      fuentes: Array.isArray(data?.fuentes) ? data.fuentes : [],
      via: "bff"
    };
  } catch (error) {
    return { ok: false, error: error?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

/** Fallback directo para desarrollo sin BFF: la llave vive solo aquí. */
async function overviewDirecto(q, fuentes) {
  if (!DEEPSEEK_API_KEY) return { ok: false, error: "no_key" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OVERVIEW_TIMEOUT_MS);
  try {
    const respuesta = await fetch(`${DEEPSEEK_BASE_URL}/v1/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${DEEPSEEK_API_KEY}`,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({
        model: OVERVIEW_MODEL,
        messages: construirMensajesOverview(q, fuentes),
        temperature: 0.2,
        max_tokens: 900,
        stream: false
      }),
      signal: controller.signal
    });
    if (respuesta.status === 401 || respuesta.status === 403) {
      return { ok: false, error: "unauthorized" };
    }
    if (respuesta.status === 429) return { ok: false, error: "quota" };
    if (!respuesta.ok) return { ok: false, error: `http_${respuesta.status}` };
    const data = await respuesta.json();
    const overview = limpiarOverview(data?.choices?.[0]?.message?.content);
    if (!overview) return { ok: false, error: "empty" };
    const citas = citasUsadas(overview, fuentes.length);
    // Sin cita válida no hay overview: la UI lo oculta (cite-or-abstain).
    if (!citas.length && !esPendiente(overview)) return { ok: false, error: "sin_citas" };
    return {
      ok: true,
      overview,
      citas,
      pendiente: esPendiente(overview),
      fuentes: fuentes.map((f) => ({
        titulo: f.titulo,
        url: f.url,
        posicion: f.posicion
      })),
      via: "directo"
    };
  } catch (error) {
    return { ok: false, error: error?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

ipcMain.handle("start:web-ads", async (_e, payload) => {
  const q = String(payload?.query ?? "").trim().slice(0, 300);
  if (!q) return { ok: false, error: "empty" };
  if (payload?.consent !== true) return { ok: false, error: "consent" };
  const categoria = categoriaDeConsulta(q);
  if (CATEGORIAS_ADS_SENSIBLES.has(categoria)) return { ok: false, error: "sensitive" };
  const clave = `${q.toLowerCase()}|${categoria}`;
  const enCache = adsCache.get(clave);
  if (enCache && enCache.expira > Date.now()) return { ...enCache.data, cached: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const respuesta = await fetch(`${BARRY_ADS_URL}/api/v1/ads/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tenantId: BARRY_ADS_TENANT,
        surface: "barry",
        placement: "search_results",
        queryCategory: categoria,
        sessionId: payload?.sessionId,
        consent: { ads: true, personalization: false }
      }),
      signal: controller.signal
    });
    if (respuesta.status === 204) return { ok: false, error: "no_fill" };
    if (!respuesta.ok) return { ok: false, error: `http_${respuesta.status}` };
    const data = await respuesta.json();
    if (!data.adId || !data.creative?.title || !data.creative?.url) {
      return { ok: false, error: "invalid" };
    }
    const ad = {
      ok: true,
      adId: String(data.adId),
      campaignId: String(data.campaignId ?? ""),
      advertiser: String(data.advertiser ?? ""),
      placement: "search_results",
      disclosure: String(data.disclosure ?? "Patrocinado"),
      trackingToken: String(data.trackingToken ?? ""),
      creative: {
        title: String(data.creative.title),
        description: String(data.creative.description ?? ""),
        url: String(data.creative.url)
      }
    };
    adsCache.set(clave, { expira: Date.now() + ADS_TTL_MS, data: ad });
    return ad;
  } catch (error) {
    return { ok: false, error: error?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle("start:web-ad-event", async (_e, payload) => {
  const evento = payload && typeof payload === "object" ? payload : {};
  const TIPOS = new Set(["ad_impression", "ad_click", "ad_viewable"]);
  if (!evento.adId || !evento.campaignId || !TIPOS.has(String(evento.type))) {
    return { ok: false, error: "invalid" };
  }
  try {
    const respuesta = await fetch(`${BARRY_ADS_URL}/api/v1/ads/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: String(evento.eventId || `${evento.type}_${evento.adId}_${Date.now()}`),
        type: String(evento.type),
        adId: String(evento.adId),
        campaignId: String(evento.campaignId),
        surface: "barry",
        sessionId: evento.sessionId ? String(evento.sessionId) : undefined,
        trackingToken: evento.trackingToken ? String(evento.trackingToken) : undefined,
        consent: { ads: true }
      })
    });
    if (!respuesta.ok) return { ok: false, http: respuesta.status };
    const data = await respuesta.json().catch(() => ({}));
    return {
      ok: true,
      billingStatus: data.billingStatus ?? null,
      chargedMicros: Number(data.chargedMicros ?? 0)
    };
  } catch {
    return { ok: false, error: "network" };
  }
});

ipcMain.handle("start:web-overview", async (_e, payload) => {
  const q = String(payload?.query ?? "").trim().slice(0, 300);
  if (!q) return { ok: false, error: "empty" };
  const fuentes = fuentesParaOverview(payload?.resultados);
  if (!fuentes.length) return { ok: false, error: "sin_fuentes" };
  const clave = `${q.toLowerCase()}|${fuentes.map((f) => f.url).join("|")}`;
  const enCache = overviewsCache.get(clave);
  if (enCache && enCache.expira > Date.now()) return { ...enCache.data, cached: true };

  let resultado = null;
  if (BARRY_SEARCH_KEY) resultado = await overviewDesdeBff(q, fuentes);
  if (!resultado?.ok && DEEPSEEK_API_KEY) resultado = await overviewDirecto(q, fuentes);
  if (!resultado) resultado = { ok: false, error: "no_key" };

  if (resultado.ok) {
    overviewsCache.set(clave, { expira: Date.now() + OVERVIEW_TTL_MS, data: resultado });
    if (overviewsCache.size > 50) {
      const ahora = Date.now();
      for (const [k, v] of overviewsCache) {
        if (v.expira <= ahora) overviewsCache.delete(k);
      }
      while (overviewsCache.size > 50) {
        overviewsCache.delete(overviewsCache.keys().next().value);
      }
    }
  }
  return resultado;
});

ipcMain.handle("start:cuenta", async (evento) => {
  if (evento?.sender && vistasPrivadas.has(evento.sender.id)) return null;
  if (cuentaJxmail === null) await actualizarCuentaJxmail();
  return cuentaJxmail;
});
ipcMain.handle("start:publicidad", async (evento) => {
  if (evento?.sender && vistasPrivadas.has(evento.sender.id)) return { mostrar: false };
  const enabled = settingsStore ? settingsStore.get("sponsoredNewTab", false) === true : false;
  const plan = cuentaJxmail?.plan || "free";
  return { enabled, plan, mostrar: debeMostrarPatrocinado({ enabled, plan }) };
});

ipcMain.handle("start:login", () => {
  abrirEnTab(JXMAIL_URL);
  return true;
});

ipcMain.handle("start:search", async (_e, texto) => {const __ctx = contextoActual();
  const url = normalizarEntrada(texto);
  if (!url) return false;
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  // Si la búsqueda llega sin pestaña activa (arranque, sesión restaurada o
  // pestaña privada), abrir una nueva en vez de fallar en silencio.
  if (!tab) {
    abrirEnTab(url);
    return true;
  }
  await tab.view.webContents.loadURL(url);
  return true;
});
ipcMain.handle("start:open", async (_e, url) => {const __ctx = contextoActual();
  if (!esUrlSegura(url)) return false;
  const tab = __ctx.activeId ? __ctx.tabs.get(__ctx.activeId) : null;
  if (!tab) return false;
  await tab.view.webContents.loadURL(url);
  return true;
});
ipcMain.handle("start:settings", () => {const __ctx = contextoActual();
  if (__ctx.shellView && !__ctx.shellView.webContents.isDestroyed()) {
    __ctx.shellView.webContents.send("panel:open-request", "settings");
  }
  return true;
});
ipcMain.handle("settings:get", () => ({
  engine: searchEngine,
  engines: Object.keys(SEARCH_ENGINES),
  custom: customSearch,
  startBackground: settingsStore?.get("startBackground", "default") || "default",
  syncHistory: settingsStore?.get("syncHistory", false) === true,
  sponsoredNewTab: settingsStore?.get("sponsoredNewTab", false) === true,
}));
ipcMain.handle("settings:set-search", (_e, engine) => {
  if (!Object.prototype.hasOwnProperty.call(SEARCH_ENGINES, engine)) return false;
  if (engine === "custom" && !customSearch) return false;
  searchEngine = engine;
  searchTemplate = SEARCH_ENGINES[engine] || "";
  settingsStore?.set("searchEngine", engine);
  return true;
});
ipcMain.handle("settings:set-start-background", (evento, valor) => {
  if (!esContextoShell(evento)) return false;
  const permitido = ["default", "aurora", "dots", "warm"].includes(String(valor)) ? String(valor) : "default";
  settingsStore?.set("startBackground", permitido);
  for (const contexto of contextosVentana) {
    for (const tab of contexto.tabs.values()) {
      if (tab.url === START_URL) {
        try { tab.view.webContents.send("start:background-update", permitido); } catch { /* cerrada */ }
      }
    }
  }
  return true;
});
ipcMain.handle("settings:set-sync-history", (_e, valor) => {
  settingsStore?.set("syncHistory", valor === true);
  return valor === true;
});
ipcMain.handle("settings:set-sponsored-newtab", (_e, valor) => {
  settingsStore?.set("sponsoredNewTab", valor === true);
  return valor === true;
});
ipcMain.handle("settings:set-custom-search", (_e, payload) => {
  const motor = motorPersonalizadoValido(payload?.name, payload?.template);
  if (!motor) return { ok: false, error: "Usa una URL https con el marcador {query}." };
  customSearch = motor;
  SEARCH_ENGINES.custom = motor.template;
  searchEngine = "custom";
  searchTemplate = motor.template;
  settingsStore?.set("customSearch", motor);
  settingsStore?.set("searchEngine", "custom");
  return { ok: true, custom: motor };
});
ipcMain.handle("cwv:get", () => ({
  enabled: cwvHabilitado(),
  resumen: cwvStore?.resumen() || []
}));
ipcMain.handle("cwv:set", (_e, habilitado) => {
  settingsStore?.set("cwvEnabled", habilitado === true);
  return cwvHabilitado();
});
ipcMain.handle("cwv:clear", () => {
  cwvStore?.limpiar();
  return true;
});

// Extensiones locales: instalación validada y content scripts aislados.
// Los handlers de mutación solo aceptan al renderer del shell (Ajustes).
ipcMain.handle("extensions:list", (evento) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  return estadoExtensiones();
});
ipcMain.handle("extensions:open-marketplace", (evento) => {
  if (!esContextoShell(evento)) return false;
  return abrirMarketplace();
});
ipcMain.handle("marketplace:data", async (evento) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  const catalogo = await catalogoExtensiones();
  const bundled = extensionStore
    ? listarBundled().map((b) => ({
        slug: b.slug,
        id: b.id,
        name: b.name,
        description: b.description,
        version: b.version,
        installed: extensionStore.get(b.id) != null,
        enabled: extensionStore.get(b.id)?.enabled === true
      }))
    : [];
  return { ...estadoExtensiones(), remote: catalogo.extensions || [], remoteOk: catalogo.ok, remoteError: catalogo.error || null, bundled, catalogInstall: Boolean(JUXY_EXTENSIONS_PUBLIC_KEY) };
});
ipcMain.handle("marketplace:install-bundled", async (evento, slug) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionInstaller || !extensionStore) return { ok: false, error: "extension_manager_no_disponible" };
  const objetivo = listarBundled().find((b) => b.slug === String(slug || ""));
  if (!objetivo) return { ok: false, error: "bundled_no_encontrado" };
  try {
    const registro = extensionInstaller.instalarDesdeCarpeta(objetivo.dir);
    limpiarErrorExtension(registro.id);
    await aplicarExtensionEnTabs(registro);
    return resultadoInstalacion(registro);
  } catch (error) {
    return detalleErrorExtension(error);
  }
});
ipcMain.handle("marketplace:install-folder", async (evento) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  return instalarExtension("folder", marketplaceWin);
});
ipcMain.handle("marketplace:install-zip", async (evento) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  return instalarExtension("zip", marketplaceWin);
});
ipcMain.handle("marketplace:install-catalog", async (evento, id) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  const remoto = crearInstaladorRemotoCatalogo();
  if (!remoto) return { ok: false, error: "catalogo_no_disponible", detail: "Instalación desde catálogo no disponible todavía." };
  const idCatalogo = String(id || "").trim();
  if (!idCatalogo) return { ok: false, error: "id_invalido" };
  let detalle;
  try {
    detalle = await remoto.obtenerDetalle(idCatalogo);
  } catch (error) {
    return detalleErrorExtension(error);
  }
  const permisos = (detalle.permisos || []).map((p) => describirPermiso(p)?.etiqueta || p).filter(Boolean);
  const confirmacion = await dialog.showMessageBox(marketplaceWin, {
    type: "question",
    title: "Instalar extensión del catálogo",
    message: `¿Instalar «${detalle.nombre || idCatalogo}» (v${detalle.version || "?"})?`,
    detail: [
      detalle.descripcion || "",
      detalle.autor ? `Autor: ${detalle.autor}` : "",
      `Permisos: ${permisos.length ? permisos.join(", ") : "Sin permisos especiales."}`,
      "La extensión se descarga del catálogo JUXA y se verifica su firma Ed25519 antes de instalar."
    ].filter(Boolean).join("\n"),
    buttons: ["Instalar", "Cancelar"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (confirmacion.response !== 0) return { ok: false, error: "cancelado" };
  try {
    const registro = await remoto.instalar(idCatalogo, { detalle });
    limpiarErrorExtension(registro.id);
    await aplicarExtensionEnTabs(registro);
    notificar("Extensión instalada", `${registro.name} · v${registro.version}`, () => abrirAjustes());
    return resultadoInstalacion(registro);
  } catch (error) {
    return detalleErrorExtension(error);
  }
});
ipcMain.handle("marketplace:set-enabled", async (evento, key, enabled) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  const id = String(key || "");
  const registro = extensionStore.get(id);
  if (!registro) return { ok: false, error: "extension_no_encontrada" };
  extensionStore.setEnabled(id, enabled === true);
  const actualizado = extensionStore.get(id);
  if (actualizado.enabled) {
    limpiarErrorExtension(id);
    await aplicarExtensionEnTabs(actualizado);
  } else {
    await retirarCssExtension(id);
  }
  return { ok: true, extension: extensionPublica(actualizado) };
});
ipcMain.handle("marketplace:remove", async (evento, key) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  const id = String(key || "");
  const registro = extensionStore.get(id);
  if (!registro) return { ok: false, error: "extension_no_encontrada" };
  const confirmacion = await dialog.showMessageBox(marketplaceWin, {
    type: "warning",
    title: "Eliminar extensión",
    message: `¿Eliminar ${registro.name}?`,
    detail: "Se borra su carpeta local y sus scripts dejan de inyectarse.",
    buttons: ["Eliminar", "Cancelar"],
    defaultId: 1,
    cancelId: 1
  });
  if (confirmacion.response !== 0) return { ok: false, error: "cancelado" };
  try {
    await retirarCssExtension(id);
    const resultado = extensionInstaller.desinstalar(id);
    limpiarErrorExtension(id);
    return { ok: true, warning: resultado.warning || null };
  } catch (error) {
    return detalleErrorExtension(error);
  }
});
ipcMain.handle("marketplace:open-folder", async (evento) => {
  if (!esContextoMarketplace(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  try {
    fs.mkdirSync(extensionInstaller.filesRoot, { recursive: true });
    const error = await shell.openPath(extensionInstaller.filesRoot);
    return { ok: !error, detail: error || null };
  } catch (error) {
    return { ok: false, detail: String(error?.message || error) };
  }
});
ipcMain.handle("marketplace:open-settings", (evento) => {const __ctx = contextoActual();
  if (!esContextoMarketplace(evento)) return false;
  if (__ctx.win) {__ctx.win.show();__ctx.win.focus();}
  abrirAjustes();
  return true;
});
ipcMain.handle("marketplace:close", (evento) => {
  if (!esContextoMarketplace(evento)) return false;
  marketplaceWin?.close();
  return true;
});
ipcMain.handle("onboarding:state", (evento) => {
  if (!esContextoOnboarding(evento)) return { ok: false, error: "origen_no_autorizado" };
  return {
    engine: searchEngine,
    engines: Object.keys(SEARCH_ENGINES),
    done: settingsStore?.get("onboardingDone", false) === true
  };
});
ipcMain.handle("onboarding:set-engine", (evento, engine) => {
  if (!esContextoOnboarding(evento)) return false;
  const id = String(engine || "");
  if (!Object.prototype.hasOwnProperty.call(SEARCH_ENGINES, id)) return false;
  if (id === "custom" && !customSearch) return false;
  searchEngine = id;
  searchTemplate = SEARCH_ENGINES[id] || "";
  settingsStore?.set("searchEngine", id);
  return true;
});
ipcMain.handle("onboarding:complete", (evento) => {
  if (!esContextoOnboarding(evento)) return false;
  settingsStore?.set("onboardingDone", true);
  onboardingWin?.close();
  return true;
});
ipcMain.handle("onboarding:close", (evento) => {
  if (!esContextoOnboarding(evento)) return false;
  onboardingWin?.close();
  return true;
});
ipcMain.handle("extensions:install-folder", async (evento) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  return instalarExtension("folder");
});
ipcMain.handle("extensions:install-zip", async (evento) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  return instalarExtension("zip");
});
ipcMain.handle("extensions:set-developer-mode", (evento, habilitado) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore) return { ok: false, error: "extension_manager_no_disponible" };
  extensionStore.setDeveloperMode(habilitado === true);
  return { ok: true, developerMode: extensionStore.developerMode() };
});
ipcMain.handle("extensions:set-enabled", async (evento, key, enabled) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  const id = String(key || "");
  const registro = extensionStore.get(id);
  if (!registro) return { ok: false, error: "extension_no_encontrada" };
  extensionStore.setEnabled(id, enabled === true);
  const actualizado = extensionStore.get(id);
  if (actualizado.enabled) {
    limpiarErrorExtension(id);
    await aplicarExtensionEnTabs(actualizado);
  } else {
    await retirarCssExtension(id);
  }
  return { ok: true, extension: extensionPublica(actualizado) };
});
ipcMain.handle("extensions:remove", async (evento, key) => {const __ctx = contextoActual();
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionStore || !extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  const id = String(key || "");
  const registro = extensionStore.get(id);
  if (!registro) return { ok: false, error: "extension_no_encontrada" };
  const confirmacion = await dialog.showMessageBox(__ctx.win, {
    type: "warning",
    title: "Eliminar extensión",
    message: `¿Eliminar ${registro.name}?`,
    detail: "Se borra su carpeta local y sus scripts dejan de inyectarse. El JS ya ejecutado en una pestaña permanece hasta recargarla.",
    buttons: ["Eliminar", "Cancelar"],
    defaultId: 1,
    cancelId: 1
  });
  if (confirmacion.response !== 0) return { ok: false, error: "cancelado" };
  try {
    await retirarCssExtension(id);
    const resultado = extensionInstaller.desinstalar(id);
    limpiarErrorExtension(id);
    return { ok: true, warning: resultado.warning || null };
  } catch (error) {
    return detalleErrorExtension(error);
  }
});
ipcMain.handle("extensions:open-folder", async (evento) => {
  if (!esContextoShell(evento)) return { ok: false, error: "origen_no_autorizado" };
  if (!extensionInstaller) return { ok: false, error: "extension_manager_no_disponible" };
  try {
    fs.mkdirSync(extensionInstaller.filesRoot, { recursive: true });
    const error = await shell.openPath(extensionInstaller.filesRoot);
    return { ok: !error, detail: error || null };
  } catch (error) {
    return { ok: false, detail: String(error?.message || error) };
  }
});

// Auto-arranque optativo: lo decide el usuario; nunca se activa solo.
ipcMain.handle("startup:get", () => {
  try {
    return app.getLoginItemSettings().openAtLogin === true;
  } catch {
    return false;
  }
});
ipcMain.handle("startup:set", (_e, habilitado) => {
  try {
    const opciones = {
      openAtLogin: habilitado === true,
      // Abre la ventana normal: Juxy no arranca escondido sin avisar.
      openAsHidden: false
    };
    // En desarrollo el ejecutable es Electron: apuntamos al proyecto.
    if (!app.isPackaged) {
      opciones.path = process.execPath;
      opciones.args = [app.getAppPath()];
    }
    app.setLoginItemSettings(opciones);
    return app.getLoginItemSettings().openAtLogin === true;
  } catch {
    return false;
  }
});

function estadoActualizador() {
  return updateManager?.status() ?? {
    enabled: false,
    feed: null,
    state: "disabled",
    version: null,
    percent: null,
    error: null,
    checkedAt: null
  };
}

ipcMain.handle("updates:status", () => estadoActualizador());
ipcMain.handle("updates:check", async () => {
  if (!updateManager) return estadoActualizador();
  return updateManager.check();
});
ipcMain.handle("updates:download", async () => {
  if (!updateManager) return estadoActualizador();
  return updateManager.download();
});
ipcMain.handle("updates:install", () => updateManager?.install() === true);

ipcMain.handle("localfiles:roots", () => ({
  ok: true,
  roots: localFilesStore ? localFilesStore.listRoots() : []
}));
ipcMain.handle("localfiles:grant", async () => {const __ctx = contextoActual();
  if (!localFilesStore) return { ok: false, error: "sin_store" };
  const opcionesSeleccion = {
    title: "Conectar carpeta local",
    properties: ["openDirectory"],
    buttonLabel: "Conectar"
  };
  const seleccion = __ctx.win && !__ctx.win.isDestroyed() ?
  await dialog.showOpenDialog(__ctx.win, opcionesSeleccion) :
  await dialog.showOpenDialog(opcionesSeleccion);
  if (seleccion.canceled || !seleccion.filePaths[0]) {
    return { ok: false, error: "cancelado" };
  }
  const ruta = seleccion.filePaths[0];
  const opcionesConfirmacion = {
    type: "question",
    title: "Permiso de carpeta",
    message: "¿Permitir que Juxy lea archivos de texto de esta carpeta?",
    detail: `${ruta}\n\nJuxy solo lee los archivos de esta carpeta. No se sube nada a la nube. Puedes revocar el permiso cuando quieras.`,
    buttons: ["Conectar", "Cancelar"],
    defaultId: 1,
    cancelId: 1
  };
  const confirmacion = __ctx.win && !__ctx.win.isDestroyed() ?
  await dialog.showMessageBox(__ctx.win, opcionesConfirmacion) :
  await dialog.showMessageBox(opcionesConfirmacion);
  if (confirmacion.response !== 0) return { ok: false, error: "cancelado" };
  try {
    return { ok: true, root: localFilesStore.grant(ruta) };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
});
ipcMain.handle("localfiles:revoke", (_e, idOrPath) => ({
  ok: localFilesStore ? localFilesStore.revoke(String(idOrPath || "")) : false
}));
ipcMain.handle("localfiles:list", (_e, entrada) => {
  if (!localFilesStore) return { ok: false, error: "sin_store" };
  try {
    const resultado = localFilesStore.listFiles(entrada?.rootId, {
      limit: entrada?.limit,
      maxDepth: entrada?.maxDepth
    });
    return { ok: true, ...resultado };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
});
ipcMain.handle("localfiles:read", (_e, entrada) => {
  if (!localFilesStore) return { ok: false, error: "sin_store" };
  try {
    return {
      ok: true,
      ...localFilesStore.readText(entrada?.rootId, entrada?.path, {
        maxBytes: entrada?.maxBytes
      })
    };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
});

ipcMain.handle("scheduler:list", () => ({
  ok: true,
  tasks: schedulerStore ? schedulerStore.list() : []
}));
ipcMain.handle("scheduler:add", (_e, entrada) => {
  if (!schedulerStore) return { ok: false, error: "sin_store" };
  try {
    const minutos = Math.max(1, Math.min(7 * 24 * 60, Number(entrada?.enMinutos) || 5));
    const runAt = entrada?.runAt ?? Date.now() + minutos * 60_000;
    const tarea = schedulerStore.add(
      {
        type: entrada?.type,
        label: entrada?.label,
        payload: entrada?.payload,
        runAt,
        repeatMinutes: entrada?.repeatMinutes
      },
      Date.now()
    );
    return { ok: true, task: tarea };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
});
ipcMain.handle("scheduler:cancel", (_e, id) => ({
  ok: schedulerStore ? schedulerStore.cancel(String(id || "")) : false
}));

ipcMain.handle("pairing:info", () => devicePairingStore ? devicePairingStore.info() : null);
ipcMain.handle("pairing:copy", () => {
  if (!devicePairingStore) return false;
  clipboard.writeText(devicePairingStore.text());
  return true;
});

ipcMain.handle("history:list", () => historyStore ? historyStore.list({ limit: 200 }) : []);

// Nueva pestaña: recientes reales del perfil (sin salir del proceso).
ipcMain.handle("start:recent", (_e, limite = 6) => {
  if (!historyStore) return [];
  const tope = Number.isFinite(Number(limite)) ? Math.min(12, Math.max(1, Math.floor(Number(limite)))) : 6;
  return historyStore.
  list({ limit: tope }).
  filter((item) => /^https?:\/\//i.test(item.url)).
  map((item) => ({ url: item.url, title: item.title || item.url, visitado: item.visitedAt || item.updatedAt || null }));
});
ipcMain.handle("bookmarks:list", () => bookmarksStore ? bookmarksStore.list() : []);
ipcMain.handle("notes:list", () => notesStore ? notesStore.list() : []);
ipcMain.handle("notes:add", (_e, texto) => {
  if (!notesStore) return null;
  const nota = notesStore.agregar(String(texto || ""));
  enviarPanel();
  return nota;
});
ipcMain.handle("notes:update", (_e, id, texto) => notesStore ? notesStore.actualizar(String(id || ""), String(texto || "")) : false);
ipcMain.handle("notes:remove", (_e, id) => {
  if (!notesStore) return false;
  const ok = notesStore.eliminar(String(id || ""));
  enviarPanel();
  return ok;
});
ipcMain.handle("sessions:list", () => namedSessionsStore ? namedSessionsStore.list() : []);
ipcMain.handle("sessions:save", (_e, nombre) => {const __ctx = contextoActual();
  if (!namedSessionsStore) return null;
  const lista = [...__ctx.tabs.values()].map((t) => ({
    id: t.id, url: t.url, privada: t.privada, pinned: t.pinned, grupo: t.grupo, muted: t.muted
  }));
  const activeId = tabActiva()?.id || null;
  return namedSessionsStore.guardarSesion(nombre, lista, activeId);
});
ipcMain.handle("sessions:load", (_e, nombre) => {
  const s = namedSessionsStore?.cargarSesion(nombre);
  if (!s) return false;
  for (const t of s.tabs) void abrirEnTab(t.url);
  return true;
});
ipcMain.handle("sessions:remove", (_e, nombre) => namedSessionsStore ? namedSessionsStore.eliminar(String(nombre || "")) : false);
ipcMain.handle("workspaces:list", () => workspacesStore ? workspacesStore.list() : []);
ipcMain.handle("workspaces:save", (_e, id, nombre) => {const __ctx = contextoActual();if (!workspacesStore) return null;const tabsAct = [...__ctx.tabs.values()].map((t) => t.url).filter((u) => /^https?:|^file:/i.test(u));return workspacesStore.guardarWorkspace(String(id || "ws_" + Date.now().toString(36)), String(nombre || "Workspace"), tabsAct);});
ipcMain.handle("workspaces:activate", (_e, id) => workspacesStore ? workspacesStore.activar(String(id || "")) : null);
ipcMain.handle("workspaces:remove", (_e, id) => workspacesStore ? workspacesStore.eliminar(String(id || "")) : false);
ipcMain.handle("media:list", () => mediaHistoryStore ? mediaHistoryStore.list() : []);
ipcMain.handle("bookmarks:has", (_e, url) => bookmarksStore ? bookmarksStore.has(String(url || "")) : false);
ipcMain.handle("bookmarks:toggle", (_e, input) => {
  if (!bookmarksStore) return { active: false, changed: false };
  const resultado = bookmarksStore.toggle({
    url: String(input?.url || ""),
    title: String(input?.title || "")
  });
  enviarPanel();
  return resultado;
});
ipcMain.handle("bookmarks:remove", (_e, url) => {
  if (!bookmarksStore) return false;
  const ok = bookmarksStore.remove(String(url || ""));
  enviarPanel();
  return ok;
});
// Sync E2E entre dispositivos (favoritos cifrados). El código se guarda en
// settings (persistente por perfil); la clave AES nunca sale del equipo.
function obtenerSyncManager() {
  if (syncManager) return syncManager;
  if (!bookmarksStore || !devicePairingStore) return null;
  syncManager = crearSyncManager({
    deviceId: devicePairingStore.id(),
    bookmarks: bookmarksStore,
    history: historyStore,
    storage: {
      isHistoryEnabled: () => (settingsStore ? settingsStore.get("syncHistory", false) === true : false),
      get: () => (settingsStore ? settingsStore.get("syncCode", "") : "") || "",
      set: (valor) => settingsStore?.set("syncCode", String(valor || "")),
      clear: () => settingsStore?.set("syncCode", ""),
      getSnapshot: () => (settingsStore ? settingsStore.get("syncSnapshot", "[]") : "[]") || "[]",
      setSnapshot: (valor) => settingsStore?.set("syncSnapshot", String(valor || "[]"))
    }
  });
  return syncManager;
}
// Sync automático en segundo plano cuando está emparejado (como un navegador):
// primer intento diferido + cada 10 min. Merge LWW (nunca borra).
function iniciarAutoSync() {
  if (syncTimer) return;
  const intentar = () => {
    const m = obtenerSyncManager();
    if (m && m.estado().emparejado) m.sincronizar().catch(() => {});
  };
  syncTimer = setInterval(intentar, 10 * 60 * 1000);
  setTimeout(intentar, 8000);
}
ipcMain.handle("sync:estado", () => {
  const m = obtenerSyncManager();
  return m ? m.estado() : { emparejado: false, codigo: "", error: "no_disponible" };
});
ipcMain.handle("sync:emparejar", (_e, codigo) => {
  const m = obtenerSyncManager();
  if (!m) return { error: "no_disponible" };
  try {
    const r = m.emparejar(String(codigo || ""));
    settingsStore?.set("syncSnapshot", "[]"); // nuevo buzón: sin snapshot previo
    return r;
  } catch (error) {
    return { error: String(error?.message || error) };
  }
});
ipcMain.handle("sync:desemparejar", () => {
  const m = obtenerSyncManager();
  settingsStore?.set("syncSnapshot", "[]");
  return m ? m.desemparejar() : { emparejado: false };
});
ipcMain.handle("sync:ahora", async () => {
  const m = obtenerSyncManager();
  if (!m) return { error: "no_disponible" };
  try {
    return await m.sincronizar();
  } catch (error) {
    return { error: String(error?.message || error) };
  }
});
ipcMain.handle("sync:dispositivos", async () => {
  const m = obtenerSyncManager();
  if (!m) return [];
  try {
    return await m.dispositivos();
  } catch {
    return [];
  }
});
async function qrDeCodigo(codigo) {
  try {
    return await QRCode.toDataURL(codigo, { margin: 1, width: 240, errorCorrectionLevel: "M" });
  } catch {
    return null;
  }
}
ipcMain.handle("sync:qr", async () => {
  const m = obtenerSyncManager();
  const codigo = m?.codigoActual?.();
  if (!codigo) return { error: "no_emparejado" };
  return { codigo, qr: await qrDeCodigo(codigo) };
});
ipcMain.handle("sync:generar", async () => {
  const m = obtenerSyncManager();
  if (!m) return { error: "no_disponible" };
  const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/1/I/O
  const bytes = require("node:crypto").randomBytes(12);
  let crudo = "";
  for (let i = 0; i < 12; i += 1) crudo += ALFABETO[bytes[i] % ALFABETO.length];
  const codigo = `${crudo.slice(0, 4)}-${crudo.slice(4, 8)}-${crudo.slice(8, 12)}`;
  try {
    m.emparejar(codigo);
    settingsStore?.set("syncSnapshot", "[]");
    return { codigo, qr: await qrDeCodigo(codigo) };
  } catch (error) {
    return { error: String(error?.message || error) };
  }
});
ipcMain.handle("history:search", (_e, query) =>
historyStore ? historyStore.list({ query: String(query || ""), limit: 200 }) : []
);
ipcMain.handle("history:clear", async () => {const __ctx = contextoActual();
  if (!__ctx.win || !historyStore) return false;
  const respuesta = await dialog.showMessageBox(__ctx.win, {
    type: "warning",
    title: "Borrar historial",
    message: "¿Borrar todo el historial de navegación?",
    detail: "Esta acción no afecta a tus descargas ni a tu cuenta JXMail.",
    buttons: ["Cancelar", "Borrar"],
    defaultId: 0,
    cancelId: 0
  });
  if (respuesta.response !== 1) return false;
  historyStore.clear();
  enviarPanel();
  return true;
});
ipcMain.handle("downloads:list", () => downloads);
ipcMain.handle("window:open-external", (_e, url) => {
  if (esUrlSegura(url)) shell.openExternal(url);
  return true;
});
ipcMain.handle("app:info", () => ({
  name: "Juxy by JUXA",
  version: app.getVersion(),
  search: "Juxy Search",
  searchEngine,
  searchUrl: searchTemplate
}));

app.setName("Juxy by JUXA");
// Windows usa AppUserModelID para que las notificaciones nativas se agrupen.
if (ES_WIN) app.setAppUserModelId("io.juxa.barry");
// Performance: bfcache para back/forward instantáneo donde Chromium lo permita.
app.commandLine.appendSwitch("enable-features", "BackForwardCache");

// Una sola instancia: el segundo lanzamiento (p. ej. un deep link) se reenvía.
const instanciaUnica = app.requestSingleInstanceLock();
if (!instanciaUnica) app.quit();

// macOS entrega los deep links por `open-url`, incluso antes de `ready`.
app.on("open-url", (evento, url) => {
  evento.preventDefault();
  manejarDeepLink(url);
});

app.on("second-instance", (_evento, argv) => {
  const enlace = enlaceEnArgv(argv);
  if (enlace) manejarDeepLink(enlace);else
  mostrarVentana();
});

app.whenReady().then(async () => {
  safeBrowsing = new SafeBrowsing({ dir: path.join(app.getPath("userData"), "safe-browsing") });
  safeBrowsing.iniciar();
  if (!instanciaUnica) return;
  profileStore = new ProfileStore(path.join(app.getPath("userData"), "profiles.json"));
  PARTITION = profileStore.partitionFor(profileStore.active().id);
  registrarAdblock();
  registrarAntiFingerprint();
  const perfilPw = profileStore?.active()?.id || "principal";
  passwordStore = new PasswordVault(
    path.join(app.getPath("userData"), `passwords-vault-${perfilPw}.json`),
    {
      legacyFile: path.join(app.getPath("userData"), `passwords-${perfilPw}.json`),
      safeStorage,
      lockMs: LOCK_MS_DEFECTO
    }
  );
  localFilesStore = new LocalFilesStore(path.join(app.getPath("userData"), "local-files.json"));
  schedulerStore = new SchedulerStore(path.join(app.getPath("userData"), "scheduler.json"));
  devicePairingStore = new DevicePairingStore(path.join(app.getPath("userData"), "device-pairing.json"));
  nativeTheme.themeSource = "system";
  try {
    const icono = iconoJuxy(512);
    if (!icono.isEmpty()) app.dock?.setIcon(icono);
    app.setAboutPanelOptions({
      applicationName: "Juxy by JUXA",
      applicationVersion: app.getVersion(),
      version: app.getVersion(),
      copyright: "© JX Labs, S.A. de C.V.",
      iconPath: path.join(IDENTITY_DIR, "barry-icon-512.png")
    });
  } catch {

    /* icono best-effort */}
  // Registra juxa:// para abrir URL o búsqueda desde el sistema.
  try {
    if (process.defaultApp) app.setAsDefaultProtocolClient("juxa", process.execPath, [app.getAppPath()]);else
    app.setAsDefaultProtocolClient("juxa");
  } catch {

    /* protocolo best-effort */}
  // Extensiones locales: estado en userData/extensions.json y archivos en
  // userData/extensions/<id>/. Los content scripts se inyectan en las pestañas.
  try {
    extensionStore = new ExtensionStore(path.join(app.getPath("userData"), "extensions.json"));
    extensionInstaller = new ExtensionInstaller({
      filesRoot: path.join(app.getPath("userData"), "extensions"),
      store: extensionStore
    });
  } catch (error) {
    console.error("No se pudo inicializar el runtime de extensiones:", error);
    extensionStore = null;
    extensionInstaller = null;
  }
  try {
    permissionsStore = new PermissionsStore(path.join(app.getPath("userData"), "permissions.json"));
  } catch (error) {
    console.error("No se pudo inicializar el store de permisos:", error);
    permissionsStore = null;
  }
  restaurarVentanas();
  iniciarAutoSync();
  if (!settingsStore?.get("onboardingDone", false)) abrirOnboarding();
  crearTray();
  registrarAtajoGlobal();
  iniciarScheduler();
  crearActualizador();
  // Comandos de emparejamiento por línea de argumentos, sin red ni secretos.
  if (process.argv.includes("--copy-device-id")) {
    const deviceId = devicePairingStore.id();
    clipboard.writeText(deviceId);
    console.log(deviceId);
  }
  if (process.argv.includes("--show-device-id")) {
    mostrarVentana();
    mostrarIdDispositivo();
  }
  const enlaceArranque = enlaceEnArgv(process.argv);
  if (enlaceArranque) manejarDeepLink(enlaceArranque);
  if (deepLinkPendiente) {
    const pendiente = deepLinkPendiente;
    deepLinkPendiente = null;
    abrirRutaDeepLink(pendiente);
  }
  void actualizarCuentaJxmail();
  app.on("activate", () => {
    if (!contextoPrincipal || !contextoPrincipal.win || contextoPrincipal.win.isDestroyed()) {
      restaurarVentanas();
    } else {
      contextoPrincipal.win.show();
      contextoPrincipal.win.focus();
    }
  });
});

app.on("before-quit", () => {
  ocultarPreviewTab();
  guardarSesion();
  saliendo = true;
});

app.on("will-quit", () => {
  try {
    globalShortcut.unregister(HOTKEY_MOSTRAR);
  } catch {

    /* atajo best-effort */}
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = null;
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = null;
  updateManager?.stop();
  if (tray) {
    try {
      tray.destroy();
    } catch {

      /* bandeja best-effort */}
    tray = null;
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});