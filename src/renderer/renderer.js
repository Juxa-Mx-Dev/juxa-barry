/**
 * Shell de Juxy by JUXA — renderer del chrome.
 * No tiene Node: solo habla con `window.barry` (preload seguro).
 */
const api = window.barry;
const $ = (id) => document.getElementById(id);
const JXMAIL_URL = "https://jxmail-web-staging-an44q7h2fq-uc.a.run.app";
// La tarjeta de Ajustes se repinta; guardamos el pintor activo para que el
// evento `updates:update` del proceso main llegue a la vista correcta.
let pintarActualizacionActiva = null;
let temporizadoresPasswords = [];

function limpiarTemporizadoresPasswords() {
  for (const temporizador of temporizadoresPasswords) {
    clearTimeout(temporizador);
    clearInterval(temporizador);
  }
  temporizadoresPasswords = [];
}

function mensajeErrorBoveda(codigo) {
  const mensajes = {
    clave_incorrecta: "No se pudo desbloquear: contraseña incorrecta o bóveda dañada.",
    bloqueada: "La bóveda está bloqueada. Desbloquéala para continuar.",
    sin_vault: "Todavía no existe una bóveda en este perfil.",
    ya_existe: "Ya existe una bóveda en este perfil.",
    maestra_corta: "La contraseña maestra debe tener al menos 10 caracteres.",
    maestra_larga: "La contraseña maestra es demasiado larga.",
    incompleto: "Faltan el sitio o la contraseña.",
    no_guardado: "No se pudo escribir la bóveda en disco.",
    legado_ilegible: "No se pudo descifrar el almacén anterior; no se creó la bóveda.",
    boveda_danada: "La bóveda está dañada o no es un archivo de Juxy.",
    csv_vacio: "El CSV está vacío.",
    formato_desconocido: "El CSV no tiene un formato Chrome o Bitwarden reconocible.",
    archivo_invalido: "El archivo no es una bóveda cifrada válida.",
    archivo_grande: "El archivo supera el tamaño máximo admitido.",
    totp_invalido: "El TOTP no es un otpauth:// válido.",
    sin_totp: "Esta entrada no tiene TOTP.",
    no_encontrada: "La entrada ya no existe.",
    red: "No se pudo verificar en HIBP: sin conexión.",
    timeout: "La verificación HIBP tardó demasiado.",
    password_vacia: "Escribe una contraseña para verificar.",
    cancelado: "Cancelado.",
  };
  if (codigo && String(codigo).startsWith("http_")) {
    return `HIBP respondió ${String(codigo).replace("http_", "HTTP ")}; no se pudo verificar.`;
  }
  return mensajes[codigo] || `Error: ${codigo || "desconocido"}.`;
}

function pintarCuentaJxmail(cuenta) {
  const boton = $("account");
  if (!boton) return;
  const avatar = boton.querySelector(".barry-avatar");
  const etiqueta = boton.querySelector(".barry-account-label");
  if (cuenta?.email) {
    const inicial = (cuenta.nombre || cuenta.email).trim().charAt(0).toUpperCase() || "J";
    if (avatar) avatar.textContent = inicial;
    if (etiqueta) {
      etiqueta.textContent = cuenta.plan
        ? `${cuenta.email} · ${cuenta.plan}`
        : cuenta.email;
    }
    boton.title = `Cuenta JXMail: ${cuenta.email} (${cuenta.plan || "free"})`;
    boton.dataset.cuenta = "activa";
  } else {
    if (avatar) avatar.textContent = "JX";
    if (etiqueta) etiqueta.textContent = "Entrar";
    boton.title = "Iniciar sesión en JXMail";
    delete boton.dataset.cuenta;
  }
}

function temaGuardado() {
  try {
    const tema = localStorage.getItem("barry-theme") || "system";
    return tema === "light" || tema === "dark" ? tema : "system";
  } catch {
    return "system";
  }
}

function temaEfectivo() {
  const explicito = document.documentElement.dataset.theme;
  if (explicito === "light" || explicito === "dark") return explicito;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function actualizarBotonTema() {
  const boton = $("theme");
  if (!boton) return;
  const oscuro = temaEfectivo() === "dark";
  const etiqueta = oscuro ? "Cambiar a modo día" : "Cambiar a modo noche";
  boton.setAttribute("aria-label", etiqueta);
  boton.title = etiqueta;
}

function aplicarTema(tema, persistir = true) {
  if (persistir) {
    try { localStorage.setItem("barry-theme", tema); } catch { /* file:// sin storage */ }
  }
  if (tema === "light" || tema === "dark") document.documentElement.dataset.theme = tema;
  else document.documentElement.removeAttribute("data-theme");
  actualizarBotonTema();
  void api.setTheme?.(tema === "light" || tema === "dark" ? tema : "system");
}

function perfilLocalGuardado() {
  try {
    return localStorage.getItem("barry-profile-name") || "";
  } catch {
    return "";
  }
}

function guardarPerfilLocal(nombre) {
  const limpio = String(nombre || "").trim().slice(0, 40);
  try {
    if (limpio) localStorage.setItem("barry-profile-name", limpio);
    else localStorage.removeItem("barry-profile-name");
  } catch {
    /* file:// sin storage */
  }
  return limpio;
}

let tabs = [];
let activeId = null;
let dragId = null;
// Micro-motion del strip: FLIP al reordenar + entrada/salida de pestañas.
let idsPintadosPrevios = new Set();
let primerPintadoTabs = true;

function movimientoReducido() {
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

function cerrarTabConAnimacion(id, el) {
  if (!el || movimientoReducido()) {
    void api.tabs.close(id);
    return;
  }
  if (el.dataset.closing === "true") return;
  el.dataset.closing = "true";
  let cerrada = false;
  const cerrar = () => {
    if (cerrada) return;
    cerrada = true;
    void api.tabs.close(id);
  };
  // Fallback por si la pestaña se repinta antes de que termine la animación.
  el.addEventListener("animationend", (event) => {
    if (event.target === el) cerrar();
  }, { once: true });
  setTimeout(cerrar, 220);
}

/* -------------------------------------------------------------------------- */
/* Sugerencias del omnibox (favoritos + historial, sin red)                    */
/* -------------------------------------------------------------------------- */

const SUGERENCIA_LIMITE = 6;
const ICONOS_SUGERENCIA = {
  buscar:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>',
  favorito:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/></svg>',
  historial:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  accion:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  ajustes:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  estrella:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/></svg>',
  descargas:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg>',
};

const ACCIONES_OMNIBOX = [
  { tipo: "accion", accion: "nueva-pestana", title: "Nueva pestaña", detalle: "Cmd/Ctrl + T" },
  { tipo: "accion", accion: "ajustes", title: "Abrir ajustes", detalle: "Cmd/Ctrl + ," },
  { tipo: "accion", accion: "historial", title: "Ver historial", detalle: "Panel lateral" },
  { tipo: "accion", accion: "favoritos", title: "Ver favoritos", detalle: "Panel lateral" },
  { tipo: "accion", accion: "descargas", title: "Ver descargas", detalle: "Panel lateral" },
];
let sugerenciasAbiertas = false;
let sugerenciasShellAbiertas = false;
let sugerenciaActiva = -1;
let sugerenciasToken = 0;
let sugerenciasTimer = null;
let sugerenciasActuales = { search: null, items: [] };

function opcionesSugeridas() {
  return [
    ...(sugerenciasActuales.acciones || []),
    ...(sugerenciasActuales.search ? [sugerenciasActuales.search] : []),
    ...sugerenciasActuales.items,
  ];
}

function notificarSugerencias(abierto) {
  if (sugerenciasShellAbiertas === abierto) return;
  sugerenciasShellAbiertas = abierto;
  void api.omnibox?.setOpen?.(abierto);
}

function cerrarSugerencias() {
  if (sugerenciasTimer) {
    clearTimeout(sugerenciasTimer);
    sugerenciasTimer = null;
  }
  sugerenciasToken += 1;
  sugerenciasAbiertas = false;
  sugerenciasActuales = { search: null, items: [], acciones: [] };
  sugerenciaActiva = -1;
  const contenedor = $("omnibox-suggest");
  if (contenedor) contenedor.hidden = true;
  const input = $("url");
  input?.setAttribute("aria-expanded", "false");
  input?.removeAttribute("aria-activedescendant");
  notificarSugerencias(false);
}

function marcarSugerenciaActiva(indice) {
  const opciones = opcionesSugeridas();
  if (!opciones.length) return;
  sugerenciaActiva = indice >= 0 && indice < opciones.length ? indice : -1;
  const lista = $("omnibox-list");
  if (!lista) return;
  for (const [i, opcion] of [...lista.children].entries()) {
    opcion.setAttribute("aria-selected", String(i === sugerenciaActiva));
    if (i === sugerenciaActiva) opcion.scrollIntoView({ block: "nearest" });
  }
  const input = $("url");
  if (!input) return;
  if (sugerenciaActiva >= 0) {
    input.setAttribute("aria-activedescendant", `omnibox-opt-${sugerenciaActiva}`);
  } else {
    input.removeAttribute("aria-activedescendant");
  }
}

function crearOpcionSugerencia(opcion, indice) {
  const item = document.createElement("li");
  item.className = "barry-suggest-item";
  item.id = `omnibox-opt-${indice}`;
  item.dataset.tipo = opcion.tipo;
  item.setAttribute("role", "option");
  item.setAttribute("aria-selected", "false");

  const icono = document.createElement("span");
  icono.className = "barry-suggest-icon";
  icono.innerHTML = opcion.tipo === "accion"
    ? (ICONOS_SUGERENCIA[opcion.accion] || ICONOS_SUGERENCIA.accion)
    : (ICONOS_SUGERENCIA[opcion.tipo] || ICONOS_SUGERENCIA.historial);

  const texto = document.createElement("span");
  texto.className = "barry-suggest-text";
  const titulo = document.createElement("strong");
  if (opcion.tipo === "buscar") {
    titulo.textContent = `Buscar «${opcion.consulta}»`;
  } else {
    titulo.textContent = opcion.title;
  }
  const detalle = document.createElement("span");
  detalle.className = "barry-suggest-detail";
  detalle.textContent = opcion.tipo === "buscar" ? "JUXA Search" : (opcion.detalle || opcion.host || opcion.url);
  texto.append(titulo, detalle);

  const tipo = document.createElement("span");
  tipo.className = "barry-suggest-kind";
  tipo.textContent =
    opcion.tipo === "accion" ? "Acción" : opcion.tipo === "buscar" ? "Intro" : opcion.tipo === "favorito" ? "Favorito" : "Historial";

  item.title = opcion.tipo === "buscar" ? opcion.consulta : opcion.tipo === "accion" ? opcion.title : opcion.url;
  item.append(icono, texto, tipo);
  item.addEventListener("pointerenter", () => marcarSugerenciaActiva(indice));
  item.addEventListener("pointerdown", (event) => event.preventDefault());
  item.addEventListener("click", () => void activarSugerencia(opcion));
  return item;
}

function pintarSugerencias() {
  const contenedor = $("omnibox-suggest");
  const lista = $("omnibox-list");
  const input = $("url");
  if (!contenedor || !lista || !input) return;
  const opciones = opcionesSugeridas();
  if (!opciones.length) {
    cerrarSugerencias();
    return;
  }
  lista.textContent = "";
  for (const [i, opcion] of opciones.entries()) lista.appendChild(crearOpcionSugerencia(opcion, i));
  contenedor.hidden = false;
  sugerenciasAbiertas = true;
  input.setAttribute("aria-expanded", "true");
  notificarSugerencias(true);
  marcarSugerenciaActiva(-1);
}

async function activarSugerencia(opcion) {
  if (!opcion) return;
  if (opcion.tipo === "accion") {
    cerrarSugerencias();
    $("url")?.blur();
    if (opcion.accion === "nueva-pestana") void api.tabs.new();
    else if (opcion.accion === "ajustes") void abrirAjustesModal();
    else if (opcion.accion === "historial") $("history")?.click();
    else if (opcion.accion === "favoritos") $("favorites")?.click();
    else if (opcion.accion === "descargas") $("downloads")?.click();
    return;
  }
  const destino = opcion.tipo === "buscar" ? opcion.consulta : opcion.url;
  cerrarSugerencias();
  $("url")?.blur();
  if (destino) await api.navigate(destino);
}

async function actualizarSugerencias() {
  const input = $("url");
  if (!input || document.activeElement !== input) return;
  if (!$("settings-modal").hidden) return;
  if (!$("drawer").hidden) await cerrarDrawer();
  const consulta = input.value.trim();
  if (!consulta) {
    sugerenciasActuales = { search: null, items: [], acciones: ACCIONES_OMNIBOX };
    pintarSugerencias();
    return;
  }
  const token = ++sugerenciasToken;
  const [favoritos, historial] = await Promise.all([
    api.bookmarks?.list ? api.bookmarks.list() : [],
    api.historySearch ? api.historySearch(consulta) : [],
  ]);
  if (token !== sugerenciasToken || document.activeElement !== input) return;
  const resultado = window.BarrySuggestions?.construirSugerencias({
    query: consulta,
    favoritos: Array.isArray(favoritos) ? favoritos : [],
    historial: Array.isArray(historial) ? historial : [],
    limit: SUGERENCIA_LIMITE,
  });
  sugerenciasActuales = resultado || { search: null, items: [] };
  // Google-Suggest: queries populares del servicio (paridad Chrome omnibox).
  try {
    if (api.suggest && consulta.length >= 2) {
      const populares = await api.suggest(consulta);
      if (token !== sugerenciasToken || document.activeElement !== input) return;
      const yaHay = new Set(sugerenciasActuales.items.map((i) => String(i.consulta || i.title || "").toLowerCase()));
      const nuevos = [];
      for (const q of populares) {
        if (!q || yaHay.has(q.toLowerCase())) continue;
        yaHay.add(q.toLowerCase());
        nuevos.push({ tipo: "buscar", consulta: q });
      }
      // Las queries populares van PRIMERO (como Chrome), luego historial.
      sugerenciasActuales.items = [...nuevos, ...sugerenciasActuales.items].slice(0, SUGERENCIA_LIMITE);
    }
  } catch { /* sin red */ }
  sugerenciaActiva = -1;
  if (!sugerenciasActuales.search && sugerenciasActuales.items.length === 0) {
    cerrarSugerencias();
    return;
  }
  pintarSugerencias();
}

function programarSugerencias(retraso = 60) {
  if (sugerenciasTimer) clearTimeout(sugerenciasTimer);
  sugerenciasTimer = setTimeout(() => {
    sugerenciasTimer = null;
    void actualizarSugerencias();
  }, retraso);
}

function activa() {
  return tabs.find((t) => t.id === activeId) || null;
}

// Menú contextual de una pestaña. Accesible por teclado (Shift+F10 / tecla
// menú) y por clic derecho; así las acciones de cierre/mute/pin/duplicar no
// dependen de un botón interactivo anidado dentro del role=tab.
function mostrarMenuTab(tab) {
  const menu = document.createElement("div");
  menu.className = "tab-menu";
  menu.setAttribute("role", "menu");
  const accion = (texto, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.role = "menuitem";
    b.textContent = texto;
    b.addEventListener("click", () => { menu.remove(); void fn(); });
    menu.appendChild(b);
  };
  accion(tab.muted ? "Activar sonido" : "Silenciar sitio", () => api.tabs.mute(tab.id));
  accion("Duplicar pestaña", () => api.tabs.duplicate(tab.id));
  accion(tab.pinned ? "Desfijar pestaña" : "Fijar pestaña", () => api.tabs.pin(tab.id));
  accion("Cerrar pestaña", () => api.tabs.close(tab.id));
  document.body.appendChild(menu);
  const cerrar = (e) => {
    if (!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener("mousedown", cerrar);
    }
  };
  setTimeout(() => document.addEventListener("mousedown", cerrar), 0);
}

let previewTabTimer = null;
let previewTabHover = null;
function ocultarPreviewTab() {
  if (previewTabTimer) clearTimeout(previewTabTimer);
  previewTabTimer = null;
  previewTabHover = null;
  void api.tabs.previewHide?.();
}
window.addEventListener("scroll", () => ocultarPreviewTab(), { passive: true });
window.addEventListener("blur", () => ocultarPreviewTab());
document.addEventListener("pointerdown", () => ocultarPreviewTab(), { passive: true });

function pintarTabs() {
  ocultarPreviewTab();
  const contenedor = $("tabs");
  // `#tabs` es el strip (flex). `#tabs-list` es el `role="tablist"` que contiene
  // SOLO pestañas; el botón "+" vive fuera del tablist para no violar
  // `aria-required-children`. `display:contents` mantiene el layout del strip.
  const listaTabs = $("tabs-list") || contenedor;
  // FLIP: registrar la posición actual antes de repintar para animar el
  // reordenamiento (drag-drop) sin tocar el DOM a mano.
  const posicionesPrevias = new Map();
  if (!primerPintadoTabs && !movimientoReducido()) {
    for (const el of contenedor.querySelectorAll("[data-anim-key]")) {
      posicionesPrevias.set(el.dataset.animKey, el.getBoundingClientRect().left);
    }
  }
  listaTabs.textContent = "";
  contenedor.querySelector(".tab-new")?.remove();
  const idsNuevos = new Set();
  for (const tab of tabs) {
    idsNuevos.add(tab.id);
    const esNueva = !primerPintadoTabs && !idsPintadosPrevios.has(tab.id);
    // La pestaña es el único hijo directo del tablist y lleva role=tab;
    // los botones/badges interiores son hijos del tab, no del tablist. Esto
    // evita `aria-required-children` (tablist exige solo hijos role=tab).
    const tabEl = document.createElement("div");
    tabEl.className = "barry-tab";
    tabEl.dataset.tabId = String(tab.id);
    tabEl.dataset.animKey = `tab:${tab.id}`;
    if (esNueva && !movimientoReducido()) {
      tabEl.dataset.enter = "true";
      tabEl.addEventListener("animationend", () => tabEl.removeAttribute("data-enter"), { once: true });
    }
    tabEl.setAttribute("role", "tab");
    tabEl.setAttribute("aria-selected", String(tab.id === activeId));
    tabEl.tabIndex = tab.id === activeId ? 0 : -1;
    tabEl.dataset.active = String(tab.id === activeId);
    if (tab.grupo) tabEl.dataset.grupo = tab.grupo;
    if (tab.pinned) tabEl.dataset.pinned = "true";
    if (tab.privada) tabEl.dataset.privada = "true";

    // Reordenar arrastrando (Chrome parity).
    tabEl.draggable = true;
    tabEl.addEventListener("dragstart", () => { dragId = tab.id; tabEl.dataset.dragging = "true"; });
    tabEl.addEventListener("dragend", () => { tabEl.removeAttribute("data-dragging"); });
    tabEl.addEventListener("dragover", (event) => { event.preventDefault(); tabEl.dataset.dropTarget = "true"; });
    tabEl.addEventListener("dragleave", () => tabEl.removeAttribute("data-drop-target"));
    tabEl.addEventListener("drop", (event) => {
      event.preventDefault();
      tabEl.removeAttribute("data-drop-target");
      if (!dragId || dragId === tab.id) { dragId = null; return; }
      const movido = dragId;
      dragId = null;
      const ids = tabs.map((t) => t.id);
      const desde = ids.indexOf(movido);
      const hasta = ids.indexOf(tab.id);
      if (desde === -1 || hasta === -1) return;
      ids.splice(desde, 1);
      ids.splice(hasta, 0, movido);
      void api.tabs.reorder?.(ids);
    });

    const nombre = tab.title || tab.url || "Nueva pestaña";
    const estados = [];
    if (tab.privada) estados.push("incógnito");
    if (tab.muted) estados.push("silenciada");
    if (tab.pinned) estados.push("fijada");
    tabEl.setAttribute("aria-label", estados.length ? `${nombre} (${estados.join(", ")})` : nombre);
    tabEl.title = nombre;

    const label = document.createElement("span");
    label.className = "tab-label";
    label.textContent = nombre;
    if (tab.loading) {
      const sp = document.createElement("span");
      sp.className = "tab-spinner";
      sp.setAttribute("aria-hidden", "true");
      tabEl.appendChild(sp);
    } else {
      const dom = (() => { try { return new URL(tab.url).hostname; } catch { return ""; } })();
      const srcFav = tab.favicon || (dom ? `https://icons.duckduckgo.com/ip3/${dom}.ico` : "");
      if (srcFav) {
        const fav = document.createElement("img");
        fav.className = "tab-favicon";
        fav.width = 16; fav.height = 16; fav.alt = ""; fav.loading = "lazy";
        fav.src = srcFav;
        fav.addEventListener("error", () => { fav.style.visibility = "hidden"; });
        tabEl.appendChild(fav);
      }
    }
    tabEl.appendChild(label);

    if (tab.privada) {
      const badge = document.createElement("span");
      badge.className = "tab-privada";
      badge.textContent = "◐";
      badge.setAttribute("aria-hidden", "true");
      tabEl.appendChild(badge);
    }
    if (tab.muted) {
      const mudo = document.createElement("span");
      mudo.className = "tab-mute";
      mudo.textContent = "🔇";
      mudo.setAttribute("aria-hidden", "true");
      tabEl.appendChild(mudo);
    }

    tabEl.addEventListener("click", (event) => {
      if (event.target.closest(".tab-close")) return;
      api.tabs.activate(tab.id);
    });
    tabEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        api.tabs.activate(tab.id);
      } else if (event.key === "F10" && event.shiftKey) {
        event.preventDefault();
        mostrarMenuTab(tab);
      } else if (event.key === "ContextMenu") {
        event.preventDefault();
        mostrarMenuTab(tab);
      }
    });

    tabEl.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      mostrarMenuTab(tab);
    });

    // Preview nativo al hover (Chrome parity). El popup es una ventana
    // frameless above the WebContentsView, así no queda oculto por la página.
    tabEl.addEventListener("pointerenter", () => {
      if (tab.privada) return;
      if (previewTabTimer) clearTimeout(previewTabTimer);
      previewTabHover = tab.id;
      previewTabTimer = setTimeout(() => {
        if (previewTabHover !== tab.id || !tabEl.isConnected) return;
        const r = tabEl.getBoundingClientRect();
        void api.tabs.preview?.(tab.id, { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
      }, 320);
    });
    tabEl.addEventListener("pointerleave", () => {
      if (previewTabHover === tab.id) ocultarPreviewTab();
    });
    tabEl.addEventListener("click", () => ocultarPreviewTab());
    tabEl.addEventListener("dragstart", () => ocultarPreviewTab());

    // Botón de cierre decorativo: solo ratón. La acción de cierre es accesible
    // por teclado vía el menú contextual (Shift+F10 / tecla menú → "Cerrar
    // pestaña") o por Cmd/Ctrl+W. No es un <button> para no anidar un control
    // interactivo dentro del role=tab (childrenPresentational).
    const close = document.createElement("span");
    close.className = "tab-close";
    close.setAttribute("aria-hidden", "true");
    close.setAttribute("role", "presentation");
    close.title = `Cerrar pestaña: ${nombre}`;
    close.textContent = "×";
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      cerrarTabConAnimacion(tab.id, tabEl);
    });
    tabEl.appendChild(close);

    listaTabs.appendChild(tabEl);
  }

  // "+" al final del strip de pestañas (Chrome parity).
  const nuevo = document.createElement("button");
  nuevo.type = "button";
  nuevo.className = "tab-new";
  nuevo.dataset.animKey = "tab-new";
  nuevo.title = "Nueva pestaña";
  nuevo.setAttribute("aria-label", "Nueva pestaña");
  nuevo.textContent = "+";
  nuevo.addEventListener("click", () => api.tabs.new());
  contenedor.appendChild(nuevo);

  // Segunda mitad del FLIP: si una pestaña (o el "+") cambió de posición,
  // arranca desde la posición anterior y deja que la transición CSS la lleve
  // al destino. También cubre la apertura, el cierre y el reordenamiento.
  if (posicionesPrevias.size) {
    const enMovimiento = [];
    for (const el of contenedor.querySelectorAll("[data-anim-key]")) {
      const previa = posicionesPrevias.get(el.dataset.animKey);
      if (previa == null) continue;
      const delta = previa - el.getBoundingClientRect().left;
      if (Math.abs(delta) < 0.5) continue;
      el.style.transition = "none";
      el.style.transform = `translateX(${delta}px)`;
      enMovimiento.push(el);
    }
    if (enMovimiento.length) {
      void contenedor.offsetWidth; // fija el punto de partida antes de soltar
      requestAnimationFrame(() => {
        for (const el of enMovimiento) {
          el.style.transition = "";
          el.style.transform = "";
        }
      });
    }
  }
  idsPintadosPrevios = idsNuevos;
  primerPintadoTabs = false;
}

function sincronizarUrl() {
  const tab = activa();
  const input = $("url");
  // Candado de seguridad (Chrome): https→seguro, http→inseguro, sin URL→oculto.
  const lock = $("lock");
  if (lock) {
    const u = tab?.url || "";
    const https = /^https:\/\//i.test(u);
    const http = /^http:\/\//i.test(u);
    lock.hidden = !(https || http);
    lock.dataset.estado = https ? "seguro" : "inseguro";
    const label = https ? "Conexión segura (HTTPS)" : "Conexión no segura (HTTP)";
    lock.setAttribute("aria-label", label);
    lock.title = label;
  }
  // No pisar lo que el usuario está escribiendo mientras la página carga.
  if (document.activeElement === input) return;
  input.value = tab && tab.url !== "about:blank" ? tab.url : "";
}

async function actualizarEstrella() {
  const boton = $("bookmark");
  const tab = activa();
  if (!boton) return;
  const url = tab?.url || "";
  const favorito = url && api.bookmarks?.has ? await api.bookmarks.has(url) : false;
  boton.setAttribute("aria-pressed", String(Boolean(favorito)));
  const etiqueta = favorito ? "Quitar de favoritos" : "Añadir a favoritos";
  boton.title = etiqueta;
  boton.setAttribute("aria-label", etiqueta);
}

function aplicarEstado(data) {
  tabs = data.tabs || [];
  activeId = data.activeId || null;
  pintarTabs();
  sincronizarUrl();
  void actualizarEstrella();
}

function pintarDrawer(kind, data) {
  const lista = $("drawer-list");
  lista.textContent = "";
  $("drawer-title").textContent =
    kind === "downloads"
      ? "Descargas"
      : kind === "settings"
        ? "Ajustes"
        : kind === "favorites"
          ? "Favoritos"
          : "Historial";

  if (kind === "settings") {
    const motores = Object.entries(NOMBRES_MOTOR);
    const etiqueta = document.createElement("label");
    etiqueta.className = "barry-setting-label";
    etiqueta.textContent = "Motor de búsqueda";
    const select = document.createElement("select");
    select.className = "barry-setting-select";
    select.id = "settings-engine";
    for (const [id, nombre] of motores) {
      const opcion = document.createElement("option");
      opcion.value = id;
      opcion.textContent = nombre;
      if (data.settings?.engine === id) opcion.selected = true;
      select.appendChild(opcion);
    }
    const guardar = document.createElement("button");
    guardar.type = "button";
    guardar.className = "barry-setting-save";
    guardar.textContent = "Guardar";
    const estado = document.createElement("span");
    estado.className = "barry-setting-status";
    guardar.addEventListener("click", async () => {
      const ok = await api.settings.setSearch(select.value);
      estado.textContent = ok ? "Motor actualizado." : "No se pudo actualizar.";
    });
    etiqueta.appendChild(select);
    lista.append(etiqueta, guardar, estado);

    const passwords = document.createElement("div");
    passwords.className = "barry-setting-block";
    const tituloPw = document.createElement("strong");
    tituloPw.textContent = "Contraseñas";
    const notaPw = document.createElement("p");
    notaPw.className = "barry-setting-note";
    notaPw.textContent = "La bóveda local se gestiona en Ajustes: desbloquear, generar, TOTP, importar/exportar.";
    const abrirBoveda = document.createElement("button");
    abrirBoveda.type = "button";
    abrirBoveda.className = "barry-setting-save";
    abrirBoveda.textContent = "Abrir Ajustes";
    abrirBoveda.addEventListener("click", () => {
      void cerrarDrawer().then(() => abrirAjustesModal());
    });
    passwords.append(tituloPw, notaPw, abrirBoveda);
    lista.appendChild(passwords);

    const perfil = document.createElement("div");
    perfil.className = "barry-setting-block";
    const tituloPerfil = document.createElement("strong");
    tituloPerfil.textContent = "Perfil";
    const selectPerfil = document.createElement("select");
    selectPerfil.className = "barry-setting-select";
    selectPerfil.id = "settings-perfil";
  selectPerfil.setAttribute("aria-label", "Perfil");
    const estadoPerfil = document.createElement("span");
    estadoPerfil.className = "barry-setting-status";
    const crearPerfil = document.createElement("button");
    crearPerfil.type = "button";
    crearPerfil.className = "barry-setting-save";
    crearPerfil.textContent = "Crear perfil";
    crearPerfil.addEventListener("click", async () => {
      const nombre = window.prompt("Nombre del perfil");
      if (!nombre) return;
      const creado = await api.profiles?.create?.(nombre);
      if (!creado) { estadoPerfil.textContent = "No se pudo crear."; return; }
      estadoPerfil.textContent = "Perfil creado. Reinicia para usarlo.";
      void cargarPerfiles();
    });
    async function cargarPerfiles() {
      const data = await api.profiles?.list?.();
      if (!data) return;
      selectPerfil.textContent = "";
      for (const p of data.profiles) {
        const opcion = document.createElement("option");
        opcion.value = p.id;
        opcion.textContent = p.name;
        if (p.id === data.activeId) opcion.selected = true;
        selectPerfil.appendChild(opcion);
      }
    }
    selectPerfil.addEventListener("change", async () => {
      const ok = await api.profiles?.set?.(selectPerfil.value);
      estadoPerfil.textContent = ok ? "Cambiando de perfil y reiniciando…" : "No se pudo cambiar.";
    });
    void cargarPerfiles();
    perfil.append(tituloPerfil, selectPerfil, crearPerfil, estadoPerfil);
    lista.appendChild(perfil);

    const idioma = document.createElement("div");
    idioma.className = "barry-setting-block";
    const tituloIdioma = document.createElement("strong");
    tituloIdioma.textContent = "Idioma";
    const selectIdioma = document.createElement("select");
    selectIdioma.className = "barry-setting-select";
    selectIdioma.id = "settings-idioma";
    for (const [id, nombre] of [["es", "Español"], ["en", "English"]]) {
      const opcion = document.createElement("option");
      opcion.value = id;
      opcion.textContent = nombre;
      try { if ((localStorage.getItem("barry-lang") || "es") === id) opcion.selected = true; } catch { /* sin storage */ }
      selectIdioma.appendChild(opcion);
    }
    selectIdioma.addEventListener("change", () => {
      try { localStorage.setItem("barry-lang", selectIdioma.value); } catch { /* sin storage */ }
      document.documentElement.lang = selectIdioma.value;
    });
    idioma.append(tituloIdioma, selectIdioma);
    lista.appendChild(idioma);

    const accesibilidad = document.createElement("div");
    accesibilidad.className = "barry-setting-block";
    const tituloA11y = document.createElement("strong");
    tituloA11y.textContent = "Accesibilidad";
    const filaMotion = document.createElement("label");
    filaMotion.className = "barry-setting-row";
    const checkMotion = document.createElement("input");
    checkMotion.type = "checkbox";
    try { checkMotion.checked = localStorage.getItem("barry-reduce-motion") === "yes"; } catch { /* sin storage */ }
    checkMotion.addEventListener("change", () => {
      try { localStorage.setItem("barry-reduce-motion", checkMotion.checked ? "yes" : "no"); } catch { /* sin storage */ }
      document.documentElement.dataset.reduceMotion = checkMotion.checked ? "true" : "false";
    });
    const labelMotion = document.createElement("span");
    labelMotion.textContent = "Reducir movimiento";
    filaMotion.append(labelMotion, checkMotion);
    accesibilidad.append(tituloA11y, filaMotion);
    lista.appendChild(accesibilidad);

    const sistema = document.createElement("div");
    sistema.className = "barry-setting-block";
    const tituloSistema = document.createElement("strong");
    tituloSistema.textContent = "Sistema";
    const nota = document.createElement("p");
    nota.className = "barry-setting-note";
    nota.textContent = "Descargas y guardados usan la carpeta Descargas del sistema. Incógnito no guarda historial.";
    sistema.append(tituloSistema, nota);
    lista.appendChild(sistema);

    const atajos = document.createElement("div");
    atajos.className = "barry-setting-block";
    const tituloAtajos = document.createElement("strong");
    tituloAtajos.textContent = "Atajos";
    atajos.appendChild(tituloAtajos);
    for (const [tecla, accion] of [
      ["⌘L", "Abrir ubicación"],
      ["⌘T", "Nueva pestaña"],
      ["⌘W", "Cerrar pestaña"],
      ["⌘R", "Recargar"],
      ["⌘[ / ⌘]", "Atrás / adelante"],
      ["⌘,", "Ajustes"],
    ]) {
      const fila = document.createElement("div");
      fila.className = "barry-setting-row";
      fila.innerHTML = `<span>${accion}</span><kbd>${tecla}</kbd>`;
      atajos.appendChild(fila);
    }
    lista.appendChild(atajos);

    const acerca = document.createElement("div");
    acerca.className = "barry-setting-block";
    const tituloAcerca = document.createElement("strong");
    tituloAcerca.textContent = "Acerca de";
    acerca.appendChild(tituloAcerca);
    const info = document.createElement("p");
    info.className = "barry-setting-note";
    info.textContent = "Juxy by JUXA · JX Labs. Búsqueda propia con IA verificable.";
    acerca.appendChild(info);
    lista.appendChild(acerca);
    return;
  }

  if (kind === "downloads") {
    const ui = window.BarryDownloadsUi || {
      formatearBytes: () => "",
      progresoDescarga: () => null,
      etiquetaEstado: (s) => s,
    };
    const items = data.downloads || [];
    if (items.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "barry-drawer-empty";
      vacio.textContent = "No hay descargas.";
      lista.appendChild(vacio);
      return;
    }
    for (const item of items) {
      const fila = document.createElement("div");
      fila.className = "barry-drawer-row";
      const nombre = document.createElement("strong");
      nombre.textContent = item.fileName;
      const pct = ui.progresoDescarga(item.receivedBytes, item.totalBytes);
      const tamano = ui.formatearBytes(item.totalBytes);
      const detalle = document.createElement("span");
      const partes = [ui.etiquetaEstado(item.status)];
      if (pct !== null) partes.push(`${pct}%`);
      if (tamano) partes.push(tamano);
      if (item.error) partes.push(item.error);
      detalle.textContent = partes.join(" · ");

      const acciones = document.createElement("div");
      acciones.className = "barry-drawer-actions";
      const boton = (texto, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "barry-secondary";
        b.textContent = texto;
        b.addEventListener("click", () => void fn());
        return b;
      };
      if (item.status === "completed") {
        acciones.append(
          boton("Abrir", () => api.downloads?.open?.(item.id)),
          boton("Mostrar", () => api.downloads?.show?.(item.id)),
        );
      } else if (item.status === "downloading" || item.status === "paused") {
        acciones.append(boton("Cancelar", () => api.downloads?.cancel?.(item.id)));
      }
      acciones.append(boton("Quitar", () => api.downloads?.remove?.(item.id)));
      fila.append(nombre, detalle, acciones);
      lista.appendChild(fila);
    }
    return;
  }

  if (kind === "favorites") {
    pintarFavoritos(data.favorites || []);
    return;
  }

  pintarHistorial(data.history || []);
}

function pintarFavoritos(items) {
  const lista = $("drawer-list");
  lista.textContent = "";
  if (items.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "barry-drawer-empty";
    vacio.textContent = "No hay favoritos. Usa la estrella en la barra.";
    lista.appendChild(vacio);
    return;
  }
  for (const item of items) {
    const fila = document.createElement("div");
    fila.className = "barry-fav-row";
    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "barry-fav-open";
    const titulo = document.createElement("strong");
    titulo.textContent = item.title || item.url;
    const url = document.createElement("span");
    url.textContent = item.url;
    abrir.append(titulo, url);
    abrir.addEventListener("click", async () => {
      await api.navigate(item.url);
      await cerrarDrawer();
    });
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "barry-fav-remove";
    quitar.textContent = "×";
    quitar.title = "Quitar de favoritos";
    quitar.setAttribute("aria-label", `Quitar de favoritos: ${item.title || item.url}`);
    quitar.addEventListener("click", async () => {
      await api.bookmarks?.remove(item.url);
      const actuales = api.bookmarks?.list ? await api.bookmarks.list() : [];
      pintarFavoritos(actuales);
      void actualizarEstrella();
    });
    fila.append(abrir, quitar);
    lista.appendChild(fila);
  }
}

function pintarHistorial(items) {
  const lista = $("drawer-list");
  lista.textContent = "";

  const herramientas = document.createElement("div");
  herramientas.className = "barry-history-tools";
  const buscador = document.createElement("input");
  buscador.type = "search";
  buscador.className = "barry-history-search";
  buscador.placeholder = "Buscar en el historial";
  buscador.setAttribute("aria-label", "Buscar en el historial");
  buscador.autocomplete = "off";
  const borrar = document.createElement("button");
  borrar.type = "button";
  borrar.className = "barry-history-clear";
  borrar.textContent = "Borrar";
  borrar.title = "Borrar todo el historial";
  herramientas.append(buscador, borrar);

  const filas = document.createElement("div");
  filas.className = "barry-history-rows";
  lista.append(herramientas, filas);

  const pintarFilas = (entradas, consulta = "") => {
    filas.textContent = "";
    if (entradas.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "barry-drawer-empty";
      vacio.textContent = consulta ? "Sin resultados." : "No hay historial.";
      filas.appendChild(vacio);
      return;
    }
    for (const item of entradas) {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "barry-drawer-row";
      const titulo = document.createElement("strong");
      titulo.textContent = item.title || item.url;
      const url = document.createElement("span");
      url.textContent = item.url;
      boton.append(titulo, url);
      boton.addEventListener("click", async () => {
        await api.navigate(item.url);
        await cerrarDrawer();
      });
      filas.appendChild(boton);
    }
  };

  pintarFilas(items);
  buscador.addEventListener("input", async () => {
    const consulta = buscador.value.trim();
    const resultados = api.historySearch
      ? await api.historySearch(consulta)
      : items.filter((item) =>
          `${item.title || ""} ${item.url}`.toLowerCase().includes(consulta.toLowerCase()),
        );
    pintarFilas(resultados, consulta);
  });
  borrar.addEventListener("click", async () => {
    const ok = api.historyClear ? await api.historyClear() : false;
    if (ok) pintarFilas([]);
  });
}

async function abrirDrawer(kind) {
  cerrarSugerencias();
  const data = await api.panel.open(kind);
  $("drawer").hidden = false;
  pintarDrawer(data.kind, data);
}

async function cerrarDrawer() {
  await api.panel.close();
  $("drawer").hidden = true;
}


const NOMBRES_MOTOR = {
  barry: "Juxy Search",
  google: "Google",
  bing: "Bing",
  brave: "Brave Search",
  duckduckgo: "DuckDuckGo",
  startpage: "Startpage",
  ecosia: "Ecosia",
  qwant: "Qwant",
  yahoo: "Yahoo",
  custom: "Personalizado",
};

function tarjetaSettings(titulo) {
  const card = document.createElement("section");
  card.className = "barry-setting-card";
  const h3 = document.createElement("h3");
  h3.textContent = titulo;
  card.appendChild(h3);
  return card;
}

function pintarSettings(data) {
  limpiarTemporizadoresPasswords();
  const body = $("settings-body");
  body.textContent = "";

  // Cuenta JXMail — acción real: abre el login de JXMail en una pestaña nueva.
  const cuenta = tarjetaSettings("Cuenta");
  const fila = document.createElement("div");
  fila.className = "barry-account-row";
  const avatar = document.createElement("span");
  avatar.className = "barry-avatar";
  avatar.textContent = "JX";
  avatar.setAttribute("aria-hidden", "true");
  const info = document.createElement("div");
  const nombre = document.createElement("strong");
  nombre.textContent = "JXMail";
  const detalle = document.createElement("span");
  detalle.textContent = "Inicia sesión para tus sesiones, historial y preferencias.";
  info.append(nombre, detalle);
  const login = document.createElement("button");
  login.type = "button";
  login.className = "barry-primary";
  login.textContent = "Iniciar sesión";
  login.addEventListener("click", async () => {
    await api.tabs.new(JXMAIL_URL);
    await cerrarAjustes();
  });
  fila.append(avatar, info, login);
  cuenta.appendChild(fila);

  // Perfil — partición aislada real; cambiar reinicia la app.
  const perfil = tarjetaSettings("Perfil");
  const notaPerfil = document.createElement("p");
  notaPerfil.className = "barry-setting-hint";
  notaPerfil.textContent = "Cada perfil usa cookies, sesión, historial y favoritos separados.";
  const selectPerfil = document.createElement("select");
  selectPerfil.className = "barry-setting-select";
  selectPerfil.id = "settings-perfil";
  selectPerfil.setAttribute("aria-label", "Perfil");
  const crearPerfil = document.createElement("button");
  crearPerfil.type = "button";
  crearPerfil.className = "barry-secondary";
  crearPerfil.textContent = "Crear perfil";
  const estadoPerfil = document.createElement("span");
  estadoPerfil.className = "barry-setting-status";
  async function cargarPerfiles() {
    const datos = await api.profiles?.list?.();
    if (!datos) return;
    selectPerfil.textContent = "";
    for (const p of datos.profiles) {
      const opcion = document.createElement("option");
      opcion.value = p.id;
      opcion.textContent = p.name;
      if (p.id === datos.activeId) opcion.selected = true;
      selectPerfil.appendChild(opcion);
    }
  }
  selectPerfil.addEventListener("change", async () => {
    const ok = await api.profiles?.set?.(selectPerfil.value);
    estadoPerfil.textContent = ok ? "Cambiando de perfil y reiniciando…" : "No se pudo cambiar.";
  });
  crearPerfil.addEventListener("click", async () => {
    const nombre = window.prompt("Nombre del perfil");
    if (!nombre) return;
    const creado = await api.profiles?.create?.(nombre);
    estadoPerfil.textContent = creado ? "Perfil creado. Cambia a él cuando quieras." : "No se pudo crear.";
    void cargarPerfiles();
  });
  void cargarPerfiles();
  perfil.append(notaPerfil, selectPerfil, crearPerfil, estadoPerfil);

  // Apariencia — día/noche/sistema.
  const apariencia = tarjetaSettings("Apariencia");
  const segmento = document.createElement("div");
  segmento.className = "barry-segment";
  for (const [id, etiqueta] of [["system", "Sistema"], ["light", "Día"], ["dark", "Noche"]]) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "barry-segment-btn" + (temaGuardado() === id ? " active" : "");
    boton.textContent = etiqueta;
    boton.setAttribute("aria-pressed", String(temaGuardado() === id));
    boton.addEventListener("click", () => {
      aplicarTema(id);
      for (const otro of segmento.querySelectorAll("button")) {
        const activo = otro === boton;
        otro.classList.toggle("active", activo);
        otro.setAttribute("aria-pressed", String(activo));
      }
    });
    segmento.appendChild(boton);
  }
  apariencia.appendChild(segmento);

  const fondoLabel = document.createElement("label");
  fondoLabel.className = "barry-setting-label";
  fondoLabel.textContent = "Fondo de nueva pestaña";
  const fondoSelect = document.createElement("select");
  fondoSelect.className = "barry-setting-select";
  fondoSelect.id = "settings-start-bg";
  for (const [id, texto] of [["default", "Predeterminado"], ["aurora", "Aurora"], ["dots", "Trama"], ["warm", "Cálido"]]) {
    const op = document.createElement("option");
    op.value = id;
    op.textContent = texto;
    let actual = data.settings?.startBackground || "default";
    if (!["default", "aurora", "dots", "warm"].includes(actual)) actual = "default";
    if (actual === id) op.selected = true;
    fondoSelect.appendChild(op);
  }
  const fondoEstado = document.createElement("span");
  fondoEstado.className = "barry-setting-status";
  fondoSelect.addEventListener("change", async () => {
    const ok = await api.settings.setStartBackground(fondoSelect.value);
    fondoEstado.textContent = ok ? "Aplicado en pestañas abiertas y nuevas." : "No se pudo guardar.";
  });
  fondoLabel.appendChild(fondoSelect);
  apariencia.append(fondoLabel, fondoEstado);

  // Búsqueda.
  const busqueda = tarjetaSettings("Búsqueda");
  const etiqueta = document.createElement("label");
  etiqueta.className = "barry-setting-label";
  etiqueta.textContent = "Motor de búsqueda";
  const select = document.createElement("select");
  select.className = "barry-setting-select";
  select.id = "settings-engine";
  for (const [id, nombreMotor] of Object.entries(NOMBRES_MOTOR)) {
    const opcion = document.createElement("option");
    opcion.value = id;
    opcion.textContent = nombreMotor;
    if (data.settings?.engine === id) opcion.selected = true;
    select.appendChild(opcion);
  }
  etiqueta.appendChild(select);
  const filaBusqueda = document.createElement("div");
  filaBusqueda.className = "barry-setting-inline";
  const guardar = document.createElement("button");
  guardar.type = "button";
  guardar.className = "barry-secondary";
  guardar.textContent = "Guardar motor";
  const estadoMotor = document.createElement("span");
  estadoMotor.className = "barry-setting-status";
  guardar.addEventListener("click", async () => {
    const ok = await api.settings.setSearch(select.value);
    estadoMotor.textContent = ok ? "Motor actualizado." : "No se pudo actualizar.";
  });
  filaBusqueda.append(guardar, estadoMotor);
  busqueda.append(etiqueta, filaBusqueda);

  // Buscador personalizado: URL https con {query}. Los motores externos
  // aplican su propia política; Juxy solo conserva la elección local.
  const custom = data.settings?.custom;
  const customBox = document.createElement("div");
  customBox.className = "barry-setting-custom";
  const customTitle = document.createElement("strong");
  customTitle.textContent = "Buscador personalizado";
  const customHint = document.createElement("p");
  customHint.className = "barry-setting-hint";
  customHint.textContent = "Nombre y URL https con el marcador {query}. Ejemplo: https://mi-buscador.com/?q={query}";
  const customName = document.createElement("input");
  customName.className = "barry-setting-input";
  customName.type = "text";
  customName.placeholder = "Mi buscador";
  customName.value = custom?.name || "";
  customName.setAttribute("aria-label", "Nombre del buscador personalizado");
  const customUrl = document.createElement("input");
  customUrl.className = "barry-setting-input";
  customUrl.type = "url";
  customUrl.placeholder = "https://mi-buscador.com/?q={query}";
  customUrl.value = custom?.template || "";
  customUrl.setAttribute("aria-label", "URL del buscador personalizado");
  const customSave = document.createElement("button");
  customSave.type = "button";
  customSave.className = "barry-secondary";
  customSave.textContent = "Guardar personalizado";
  const customStatus = document.createElement("span");
  customStatus.className = "barry-setting-status";
  customSave.addEventListener("click", async () => {
    const res = await api.settings.setCustomSearch({ name: customName.value, template: customUrl.value });
    if (res?.ok) {
      customStatus.textContent = "Buscador personalizado guardado y activo.";
      select.value = "custom";
      estadoMotor.textContent = "";
    } else {
      customStatus.textContent = res?.error || "No se pudo guardar.";
    }
  });
  customBox.append(customTitle, customHint, customName, customUrl, customSave, customStatus);
  busqueda.append(customBox);
  const privacidadMotor = document.createElement("p");
  privacidadMotor.className = "barry-setting-hint";
  privacidadMotor.textContent = "Los motores externos aplican su propia política de privacidad; Juxy solo guarda tu elección en este equipo.";
  busqueda.append(privacidadMotor);

  // Privacidad — limpia cookies/caché de la partición, no la cuenta JXMail.
  const privacidad = tarjetaSettings("Privacidad");
  const nota = document.createElement("p");
  nota.className = "barry-setting-hint";
  nota.textContent = "Cookies, almacenamiento y caché de este equipo. No se comparte entre cuentas.";
  const filaPrivacidad = document.createElement("div");
  filaPrivacidad.className = "barry-setting-inline";
  const borrar = document.createElement("button");
  borrar.type = "button";
  borrar.className = "barry-secondary";
  borrar.textContent = "Borrar datos de navegación";
  const estadoBorrar = document.createElement("span");
  estadoBorrar.className = "barry-setting-status";
  borrar.addEventListener("click", async () => {
    const ok = await api.privacy.clear();
    estadoBorrar.textContent = ok ? "Datos borrados." : "Cancelado.";
  });
  filaPrivacidad.append(borrar, estadoBorrar);
  privacidad.append(nota, filaPrivacidad);

  // Rendimiento de campo (CWV) — consentimiento explícito, datos locales.
  const rendimiento = tarjetaSettings("Rendimiento de campo");
  const notaCwv = document.createElement("p");
  notaCwv.className = "barry-setting-hint";
  notaCwv.textContent = "Mide LCP, CLS, INP, FCP y TTFB de las páginas que visitas. Solo si lo activas; los datos se guardan en este equipo y no salen de Juxy.";
  const filaCwv = document.createElement("label");
  filaCwv.className = "barry-setting-row";
  const checkCwv = document.createElement("input");
  checkCwv.type = "checkbox";
  const labelCwv = document.createElement("span");
  labelCwv.textContent = "Activar medición de rendimiento";
  filaCwv.append(labelCwv, checkCwv);
  const filaCwvAcciones = document.createElement("div");
  filaCwvAcciones.className = "barry-setting-inline";
  const borrarCwv = document.createElement("button");
  borrarCwv.type = "button";
  borrarCwv.className = "barry-secondary";
  borrarCwv.textContent = "Borrar muestras";
  const estadoCwv = document.createElement("span");
  estadoCwv.className = "barry-setting-status";
  filaCwvAcciones.append(borrarCwv, estadoCwv);
  const cuerpoCwv = document.createElement("div");
  cuerpoCwv.className = "barry-perm-body";
  rendimiento.append(notaCwv, filaCwv, filaCwvAcciones, cuerpoCwv);
  async function cargarCwv() {
    const r = await api.cwv?.get?.();
    checkCwv.checked = Boolean(r?.enabled);
    cuerpoCwv.textContent = "";
    const resumen = r?.resumen || [];
    if (!resumen.length) {
      const vacio = document.createElement("p");
      vacio.className = "barry-setting-status";
      vacio.textContent = "Todavía no hay muestras.";
      cuerpoCwv.appendChild(vacio);
      return;
    }
    for (const origen of resumen) {
      const host = document.createElement("strong");
      host.className = "barry-perm-host";
      host.textContent = origen.origen;
      const metricas = Object.entries(origen.metricas || {})
        .map(([k, v]) => `${k.toUpperCase()} p75 ${v.p75}${k === "cls" ? "" : " ms"} (${v.n})`)
        .join(" · ");
      const detalle = document.createElement("p");
      detalle.className = "barry-setting-status";
      detalle.textContent = metricas;
      cuerpoCwv.append(host, detalle);
    }
  }
  checkCwv.addEventListener("change", async () => {
    const ok = await api.cwv?.set?.(checkCwv.checked);
    estadoCwv.textContent = ok ? "Actualizado." : "No se pudo actualizar.";
  });
  borrarCwv.addEventListener("click", async () => {
    await api.cwv?.clear?.();
    await cargarCwv();
    estadoCwv.textContent = "Muestras borradas.";
  });
  void cargarCwv();

  // Permisos de sitios — decisiones HITL de cámara/mic/ubicación/etc.
  const permisos = tarjetaSettings("Permisos de sitios");
  const notaPermisos = document.createElement("p");
  notaPermisos.className = "barry-setting-hint";
  notaPermisos.textContent = "Cámara, micrófono, ubicación, notificaciones y portapapeles. Cada decisión se recuerda por sitio.";
  const cuerpoPermisos = document.createElement("div");
  cuerpoPermisos.className = "barry-perm-body";
  permisos.append(notaPermisos, cuerpoPermisos);
  async function cargarPermisos() {
    const r = await api.permissions?.list?.();
    cuerpoPermisos.textContent = "";
    const listaPermisos = r?.permisos || [];
    if (!listaPermisos.length) {
      const vacio = document.createElement("p");
      vacio.className = "barry-setting-status";
      vacio.textContent = "Todavía no hay permisos guardados.";
      cuerpoPermisos.appendChild(vacio);
      return;
    }
    for (const origen of listaPermisos) {
      const host = document.createElement("strong");
      host.className = "barry-perm-host";
      host.textContent = origen.origin;
      cuerpoPermisos.appendChild(host);
      for (const permiso of origen.permisos) {
        const fila = document.createElement("div");
        fila.className = "barry-setting-inline";
        const chip = document.createElement("span");
        chip.className = "barry-perm-chip";
        chip.textContent = `${permiso.nombre} · ${permiso.permitido ? "Permitido" : "Bloqueado"}`;
        const revocar = document.createElement("button");
        revocar.type = "button";
        revocar.className = "barry-secondary";
        revocar.textContent = "Quitar";
        revocar.addEventListener("click", async () => {
          await api.permissions?.revoke?.({ origin: origen.origin, permission: permiso.id });
          void cargarPermisos();
        });
        fila.append(chip, revocar);
        cuerpoPermisos.appendChild(fila);
      }
    }
  }
  void cargarPermisos();

  // Contraseñas — bóveda local con contraseña maestra (scrypt + AES-256-GCM).
  const passwords = tarjetaSettings("Contraseñas");
  const notaPw = document.createElement("p");
  notaPw.className = "barry-setting-hint";
  const estadoPw = document.createElement("p");
  estadoPw.className = "barry-setting-status";
  estadoPw.setAttribute("role", "status");
  estadoPw.setAttribute("aria-live", "polite");
  const cuerpoPw = document.createElement("div");
  cuerpoPw.className = "barry-pw-body";
  passwords.append(notaPw, estadoPw, cuerpoPw);

  const decirPw = (texto) => { estadoPw.textContent = texto || ""; };
  const botonPw = (texto, clase = "barry-secondary") => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = clase;
    boton.textContent = texto;
    return boton;
  };
  const campoPw = (etiqueta, tipo, placeholder) => {
    const label = document.createElement("label");
    label.textContent = etiqueta;
    const input = document.createElement("input");
    input.type = tipo;
    input.placeholder = placeholder || "";
    input.autocomplete = tipo === "password" ? "new-password" : "off";
    label.appendChild(input);
    return { label, input };
  };
  const filaPw = (...elementos) => {
    const fila = document.createElement("div");
    fila.className = "barry-setting-inline";
    fila.append(...elementos);
    return fila;
  };

  async function importarCsvPw() {
    decirPw("Esperando archivo CSV…");
    const r = await api.passwords?.importCsv?.();
    if (!r?.ok) {
      decirPw(r?.error === "cancelado" ? "" : mensajeErrorBoveda(r?.error));
      return;
    }
    const extra = [];
    if (r.invalidasCsv) extra.push(`${r.invalidasCsv} filas inválidas`);
    if (r.invalidas) extra.push(`${r.invalidas} entradas inválidas`);
    if (r.totpInvalidos) extra.push(`${r.totpInvalidos} TOTP inválidos`);
    if (r.ignoradasCsv) extra.push(`${r.ignoradasCsv} no-login ignoradas`);
    await refrescarBovedaPw(
      `Importadas ${r.importadas} · omitidas ${r.omitidas}${extra.length ? ` · ${extra.join(" · ")}` : ""} (${r.formato}).`,
    );
  }

  async function exportarCsvPw(formato) {
    decirPw("Preparando exportación…");
    const r = await api.passwords?.exportCsv?.(formato);
    if (!r?.ok) {
      decirPw(r?.error === "cancelado" ? "" : mensajeErrorBoveda(r?.error));
      return;
    }
    await refrescarBovedaPw(`Exportado en ${r.path}. El CSV no está cifrado; protégelo y bórralo al terminar.`);
  }

  async function exportarCifradoPw() {
    decirPw("Preparando exportación cifrada…");
    const r = await api.passwords?.exportEncrypted?.();
    if (!r?.ok) {
      decirPw(r?.error === "cancelado" ? "" : mensajeErrorBoveda(r?.error));
      return;
    }
    await refrescarBovedaPw(`Bóveda cifrada exportada en ${r.path}.`);
  }

  async function importarCifradoPw() {
    const password = window.prompt("Contraseña maestra del archivo cifrado");
    if (!password) return;
    decirPw("Esperando archivo cifrado…");
    const r = await api.passwords?.importEncrypted?.(password);
    if (!r?.ok) {
      decirPw(r?.error === "cancelado" ? "" : mensajeErrorBoveda(r?.error));
      return;
    }
    await refrescarBovedaPw(`Importadas ${r.importadas} · omitidas ${r.omitidas} desde la bóveda cifrada.`);
  }

  function pintarCrearBoveda(datos) {
    notaPw.textContent = "Crea una contraseña maestra. Se deriva con scrypt y cifra la bóveda con AES-256-GCM. No se guarda en claro y no hay recuperación ni sync.";
    if (datos.migracionPendiente) {
      const aviso = document.createElement("p");
      aviso.className = "barry-setting-hint";
      aviso.textContent = `Al crearla se migrarán ${datos.legadoEntradas} contraseña(s) del almacén anterior; el archivo viejo se conserva como respaldo.`;
      cuerpoPw.appendChild(aviso);
    }
    const form = document.createElement("form");
    form.className = "barry-pw-form";
    const pass = campoPw("Contraseña maestra (mínimo 10)", "password", "Frase larga y única");
    const confirmar = campoPw("Repite la contraseña maestra", "password", "");
    const acciones = document.createElement("div");
    acciones.className = "barry-pw-actions";
    const crear = botonPw("Crear bóveda", "barry-primary");
    crear.type = "submit";
    acciones.appendChild(crear);
    form.append(pass.label, confirmar.label, acciones);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (pass.input.value !== confirmar.input.value) {
        decirPw("Las contraseñas maestras no coinciden.");
        return;
      }
      decirPw("Derivando clave…");
      const r = await api.passwords?.crear?.(pass.input.value);
      if (!r?.ok) {
        decirPw(mensajeErrorBoveda(r?.error));
        return;
      }
      const pendientes = (r.legadoFallidas || 0) + (r.legadoInvalidas || 0);
      const extra = pendientes ? ` ${pendientes} del almacén anterior quedaron pendientes.` : "";
      await refrescarBovedaPw(`Bóveda creada con ${r.entradas ?? 0} entrada(s).${extra}`);
    });
    cuerpoPw.appendChild(form);
  }

  function pintarDesbloquearBoveda(datos) {
    notaPw.textContent = `Bóveda bloqueada. Se bloquea automáticamente tras ${Math.max(1, Math.round((datos.lockMs || 300000) / 60000))} min de inactividad.`;
    const form = document.createElement("form");
    form.className = "barry-pw-form";
    const pass = campoPw("Contraseña maestra", "password", "");
    const acciones = document.createElement("div");
    acciones.className = "barry-pw-actions";
    const desbloquear = botonPw("Desbloquear", "barry-primary");
    desbloquear.type = "submit";
    acciones.appendChild(desbloquear);
    form.append(pass.label, acciones);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      decirPw("Derivando clave…");
      const r = await api.passwords?.desbloquear?.(pass.input.value);
      if (!r?.ok) {
        decirPw(mensajeErrorBoveda(r?.error));
        pass.input.select();
        return;
      }
      await refrescarBovedaPw(`Bóveda desbloqueada (${r.entradas ?? 0} entradas).`);
    });
    cuerpoPw.appendChild(form);
    pass.input.focus();
  }

  function pintarBovedaAbierta(datos) {
    notaPw.textContent = "Bóveda local desbloqueada. Sin sync; la llave solo vive mientras la sesión está desbloqueada.";
    const acciones = filaPw();
    const bloquear = botonPw("Bloquear ahora");
    bloquear.addEventListener("click", async () => {
      await api.passwords?.bloquear?.();
      await refrescarBovedaPw("Bóveda bloqueada.");
    });
    acciones.appendChild(bloquear);
    if (datos.legadoPendiente) {
      const migrar = botonPw(`Migrar ${datos.legadoEntradas} del almacén anterior`);
      migrar.addEventListener("click", async () => {
        decirPw("Migrando almacén anterior…");
        const r = await api.passwords?.migrarLegado?.();
        if (!r?.ok) {
          decirPw(mensajeErrorBoveda(r?.error));
          return;
        }
        const extra = r.fallidas ? ` · ${r.fallidas} sin descifrar` : "";
        await refrescarBovedaPw(`Migradas ${r.importadas} · omitidas ${r.omitidas}${extra}.`);
      });
      acciones.appendChild(migrar);
    }
    // Higiene: recordatorio local de contraseñas a revisar.
    api.passwords?.hygiene?.().then((alertas) => {
      if (!Array.isArray(alertas) || !alertas.length) return;
      const porTipo = {};
      for (const a of alertas) porTipo[a.tipo] = (porTipo[a.tipo] || 0) + 1;
      const etiquetas = { antigua: "viejas", reutilizada: "reutilizadas", debil: "débiles" };
      const partes = Object.entries(porTipo).map(([t, n]) => `${n} ${etiquetas[t] || t}`);
      const badge = document.createElement("span");
      badge.className = "barry-pw-hygiene";
      badge.textContent = `Revisar: ${partes.join(" · ")}`;
      acciones.appendChild(badge);
    }).catch(() => {});
    cuerpoPw.appendChild(acciones);

    const lista = document.createElement("div");
    lista.className = "barry-setting-list";
    if (!datos.entradas.length) {
      const vacio = document.createElement("p");
      vacio.className = "barry-setting-hint";
      vacio.textContent = "La bóveda está vacía. Añade una entrada o importa un CSV.";
      lista.appendChild(vacio);
    }
    for (const entrada of datos.entradas) {
      const fila = document.createElement("div");
      fila.className = "barry-setting-row";
      const texto = document.createElement("span");
      texto.textContent = `${entrada.name || entrada.origin} · ${entrada.username || "sin usuario"}`;
      texto.title = entrada.origin;
      fila.appendChild(texto);

      if (entrada.tieneTotp) {
        const codigo = document.createElement("span");
        codigo.className = "barry-setting-status";
        codigo.textContent = "TOTP";
        const ver = botonPw("Ver TOTP");
        ver.addEventListener("click", async () => {
          const r = await api.passwords?.totp?.(entrada.id);
          if (!r?.ok) {
            codigo.textContent = mensajeErrorBoveda(r?.error);
            return;
          }
          let restantes = r.restantes;
          codigo.textContent = `${r.code} · ${restantes}s`;
          const intervalo = setInterval(() => {
            restantes -= 1;
            if (restantes <= 0) {
              clearInterval(intervalo);
              codigo.textContent = "Código expirado; pulsa Ver TOTP.";
              return;
            }
            codigo.textContent = `${r.code} · ${restantes}s`;
          }, 1000);
          temporizadoresPasswords.push(intervalo);
        });
        fila.append(codigo, ver);
      }

      const quitar = botonPw("Eliminar");
      quitar.addEventListener("click", async () => {
        const r = await api.passwords?.remove?.(entrada.id);
        if (!r?.ok) {
          decirPw(mensajeErrorBoveda(r?.error));
          return;
        }
        await refrescarBovedaPw(`Eliminada: ${entrada.name || entrada.origin}.`);
      });
      fila.appendChild(quitar);
      lista.appendChild(fila);
    }
    cuerpoPw.appendChild(lista);

    const form = document.createElement("form");
    form.className = "barry-pw-form";
    const sitio = campoPw("Sitio", "text", "https://…");
    const usuario = campoPw("Usuario", "text", "ana@ejemplo.com");
    const pass = campoPw("Contraseña", "password", "");
    const totp = campoPw("TOTP opcional", "text", "otpauth://totp/…");
    const accionesForm = document.createElement("div");
    accionesForm.className = "barry-pw-actions";
    const generar = botonPw("Generar");
    const verificar = botonPw("Verificar HIBP");
    const guardar = botonPw("Guardar", "barry-primary");
    guardar.type = "submit";
    generar.addEventListener("click", async () => {
      const r = await api.passwords?.generate?.({ longitud: 20 });
      if (!r?.ok || !r.password) {
        decirPw("No se pudo generar la contraseña.");
        return;
      }
      pass.input.value = r.password;
      decirPw(`Generada (${r.fuerza?.nivel || "?"}, ${r.fuerza?.bits || "?"} bits). Puedes guardarla o verificarla en HIBP.`);
    });
    verificar.addEventListener("click", async () => {
      const valor = pass.input.value;
      if (!valor) {
        decirPw("Escribe o genera una contraseña antes de verificar.");
        return;
      }
      decirPw("Verificando con k-anonymity: solo se envía el prefijo SHA-1…");
      const r = await api.passwords?.hibp?.(valor);
      if (!r?.ok) {
        decirPw(mensajeErrorBoveda(r?.error));
        return;
      }
      if (r.comprometida) {
        decirPw(`Filtrada ${Number(r.conteo).toLocaleString("es-MX")} veces en HIBP. No la uses.`);
      } else {
        decirPw("No aparece en la base de HIBP (k-anonymity, sin enviar la contraseña).");
      }
    });
    accionesForm.append(generar, verificar, guardar);
    form.append(sitio.label, usuario.label, pass.label, totp.label, accionesForm);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const r = await api.passwords?.save?.({
        origin: sitio.input.value,
        username: usuario.input.value,
        password: pass.input.value,
        totp: totp.input.value,
      });
      if (!r?.ok) {
        decirPw(mensajeErrorBoveda(r?.error));
        return;
      }
      await refrescarBovedaPw(`Guardada: ${sitio.input.value}.`);
    });
    cuerpoPw.appendChild(form);

    const archivos = filaPw();
    const importar = botonPw("Importar CSV…");
    const chrome = botonPw("Exportar Chrome CSV…");
    const bitwarden = botonPw("Exportar Bitwarden CSV…");
    const cifrado = botonPw("Exportar cifrado…");
    const importarCifrado = botonPw("Importar cifrado…");
    importar.addEventListener("click", () => void importarCsvPw());
    chrome.addEventListener("click", () => void exportarCsvPw("chrome"));
    bitwarden.addEventListener("click", () => void exportarCsvPw("bitwarden"));
    cifrado.addEventListener("click", () => void exportarCifradoPw());
    importarCifrado.addEventListener("click", () => void importarCifradoPw());
    archivos.append(importar, chrome, bitwarden, cifrado, importarCifrado);
    cuerpoPw.appendChild(archivos);

    const aviso = document.createElement("p");
    aviso.className = "barry-setting-hint";
    aviso.textContent = "Los CSV se exportan sin cifrar (compatibles con Chrome y Bitwarden). La exportación cifrada usa tu contraseña maestra.";
    cuerpoPw.appendChild(aviso);
  }

  async function refrescarBovedaPw(mensaje = "") {
    limpiarTemporizadoresPasswords();
    const datos = await api.passwords?.status?.();
    if (!datos) {
      notaPw.textContent = "La bóveda no está disponible.";
      return;
    }
    cuerpoPw.textContent = "";
    decirPw(mensaje);
    if (!datos.existe) {
      pintarCrearBoveda(datos);
      return;
    }
    if (datos.bloqueada) {
      pintarDesbloquearBoveda(datos);
      return;
    }
    pintarBovedaAbierta(datos);
  }

  void refrescarBovedaPw();

  const idioma = tarjetaSettings("Idioma");
  const selectIdioma = document.createElement("select");
  selectIdioma.className = "barry-setting-select";
  selectIdioma.setAttribute("aria-label", "Idioma");
  for (const [id, nombre] of [["es", "Español"], ["en", "English"]]) {
    const opcion = document.createElement("option");
    opcion.value = id;
    opcion.textContent = nombre;
    try { if ((localStorage.getItem("barry-lang") || "es") === id) opcion.selected = true; } catch { /* sin storage */ }
    selectIdioma.appendChild(opcion);
  }
  selectIdioma.addEventListener("change", () => {
    try { localStorage.setItem("barry-lang", selectIdioma.value); } catch { /* sin storage */ }
    document.documentElement.lang = selectIdioma.value;
  });
  idioma.appendChild(selectIdioma);

  const accesibilidad = tarjetaSettings("Accesibilidad");
  const filaMotion = document.createElement("label");
  filaMotion.className = "barry-setting-row";
  const checkMotion = document.createElement("input");
  checkMotion.type = "checkbox";
  try { checkMotion.checked = localStorage.getItem("barry-reduce-motion") === "yes"; } catch { /* sin storage */ }
  checkMotion.addEventListener("change", () => {
    try { localStorage.setItem("barry-reduce-motion", checkMotion.checked ? "yes" : "no"); } catch { /* sin storage */ }
    document.documentElement.dataset.reduceMotion = checkMotion.checked ? "true" : "false";
  });
  const labelMotion = document.createElement("span");
  labelMotion.textContent = "Reducir movimiento";
  filaMotion.append(labelMotion, checkMotion);
  accesibilidad.appendChild(filaMotion);

  // Inicio — auto-arranque opcional, aplicado por el sistema operativo.
  const inicio = tarjetaSettings("Inicio");
  const filaAuto = document.createElement("label");
  filaAuto.className = "barry-setting-row";
  const textoAuto = document.createElement("span");
  textoAuto.textContent = "Abrir Juxy al iniciar sesión";
  const checkAuto = document.createElement("input");
  checkAuto.type = "checkbox";
  checkAuto.id = "settings-autostart";
  const estadoAuto = document.createElement("p");
  estadoAuto.className = "barry-setting-hint";
  estadoAuto.textContent = "Opcional. Juxy no se registra solo.";
  checkAuto.addEventListener("change", async () => {
    const ok = await api.startup?.set?.(checkAuto.checked);
    const activo = ok === true ? await api.startup?.get?.() : false;
    checkAuto.checked = activo === true;
    estadoAuto.textContent =
      ok === true
        ? activo
          ? "Se abrirá al iniciar sesión."
          : "Auto-arranque desactivado."
        : "No disponible en este equipo.";
  });
  filaAuto.append(textoAuto, checkAuto);
  inicio.append(filaAuto, estadoAuto);
  void api.startup?.get?.().then((activo) => {
    checkAuto.checked = activo === true;
  });

  // Enterprise — política de URLs por organización.
  const politicaCard = tarjetaSettings("Política de URLs (enterprise)");
  const notaPolitica = document.createElement("p");
  notaPolitica.className = "barry-setting-hint";
  notaPolitica.textContent = "Allowlist y blocklist por host (uno por línea, admite *.dominio). Con allowlist, el resto se bloquea.";
  const allow = document.createElement("textarea");
  allow.className = "barry-setting-textarea";
  allow.placeholder = "juxa.io\n*.example.com";
  allow.setAttribute("aria-label", "Dominios permitidos");
  const block = document.createElement("textarea");
  block.className = "barry-setting-textarea";
  block.placeholder = "malware.example";
  block.setAttribute("aria-label", "Dominios bloqueados");
  const guardarPolitica = document.createElement("button");
  guardarPolitica.type = "button";
  guardarPolitica.className = "barry-secondary";
  guardarPolitica.textContent = "Guardar política";
  const estadoPolitica = document.createElement("span");
  estadoPolitica.className = "barry-setting-status";
  api.policy?.get?.().then((p) => {
    if (!p) return;
    allow.value = (p.allowlist || []).join("\n");
    block.value = (p.blocklist || []).join("\n");
  }).catch(() => {});
  guardarPolitica.addEventListener("click", async () => {
    const r = await api.policy?.set?.({
      allowlist: allow.value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean),
      blocklist: block.value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean),
    });
    estadoPolitica.textContent = r ? "Política aplicada." : "No se pudo guardar.";
  });
  politicaCard.append(notaPolitica, allow, block, guardarPolitica, estadoPolitica);

  // Archivos locales — consentimiento por carpeta; solo lectura, sin subir.
  const archivosCard = tarjetaSettings("Archivos locales");
  const notaArchivos = document.createElement("p");
  notaArchivos.className = "barry-setting-hint";
  notaArchivos.textContent = "Juxy solo ve las carpetas que conectes. Lee texto acotado y no sube nada a la nube.";
  const filaArchivos = document.createElement("div");
  filaArchivos.className = "barry-setting-inline";
  const conectarCarpeta = document.createElement("button");
  conectarCarpeta.type = "button";
  conectarCarpeta.className = "barry-secondary";
  conectarCarpeta.textContent = "Conectar carpeta…";
  const estadoArchivos = document.createElement("span");
  estadoArchivos.className = "barry-setting-status";
  filaArchivos.append(conectarCarpeta, estadoArchivos);
  const raicesArchivos = document.createElement("div");
  raicesArchivos.className = "barry-local-roots";

  async function cargarRaicesArchivos() {
    const datos = await api.localFiles?.roots?.();
    raicesArchivos.textContent = "";
    const raices = datos?.roots || [];
    if (raices.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "barry-setting-hint";
      vacio.textContent = "Sin carpetas conectadas.";
      raicesArchivos.appendChild(vacio);
      return;
    }
    for (const raiz of raices) {
      const fila = document.createElement("div");
      fila.className = "barry-local-root";
      const ruta = document.createElement("span");
      ruta.textContent = `${raiz.label} · ${raiz.path}`;
      const ver = document.createElement("button");
      ver.type = "button";
      ver.className = "barry-secondary";
      ver.textContent = "Ver archivos";
      const quitar = document.createElement("button");
      quitar.type = "button";
      quitar.className = "barry-secondary";
      quitar.textContent = "Quitar";
      const detalle = document.createElement("div");
      detalle.className = "barry-local-detail";
      detalle.hidden = true;
      ver.addEventListener("click", async () => {
        if (!detalle.hidden) {
          detalle.hidden = true;
          return;
        }
        detalle.textContent = "";
        detalle.hidden = false;
        const listado = await api.localFiles?.list?.({ rootId: raiz.id, limit: 60, maxDepth: 3 });
        if (!listado?.ok) {
          detalle.textContent = `No se pudo listar: ${listado?.error || "error"}`;
          return;
        }
        if (listado.files.length === 0) {
          detalle.textContent = "No hay archivos de texto en esta carpeta.";
          return;
        }
        const listaArchivos = document.createElement("div");
        listaArchivos.className = "barry-local-files";
        const vista = document.createElement("pre");
        vista.className = "barry-file-preview";
        vista.hidden = true;
        for (const archivo of listado.files.slice(0, 40)) {
          const botonArchivo = document.createElement("button");
          botonArchivo.type = "button";
          botonArchivo.className = "barry-local-file";
          botonArchivo.textContent = archivo.path;
          botonArchivo.addEventListener("click", async () => {
            const leido = await api.localFiles?.read?.({ rootId: raiz.id, path: archivo.path });
            vista.hidden = false;
            vista.textContent = leido?.ok
              ? `${archivo.path}${leido.truncated ? " (lectura acotada)" : ""}\n\n${leido.content}`
              : `No se pudo leer ${archivo.path}: ${leido?.error || "error"}`;
          });
          listaArchivos.appendChild(botonArchivo);
        }
        detalle.append(listaArchivos, vista);
        if (listado.truncated) {
          const aviso = document.createElement("p");
          aviso.className = "barry-setting-hint";
          aviso.textContent = "Listado acotado; conecta una carpeta más específica si hace falta.";
          detalle.appendChild(aviso);
        }
      });
      quitar.addEventListener("click", async () => {
        const resultado = await api.localFiles?.revoke?.(raiz.id);
        estadoArchivos.textContent = resultado?.ok ? "Carpeta desconectada." : "No se pudo quitar.";
        await cargarRaicesArchivos();
      });
      fila.append(ruta, ver, quitar, detalle);
      raicesArchivos.appendChild(fila);
    }
  }

  conectarCarpeta.addEventListener("click", async () => {
    estadoArchivos.textContent = "Esperando permiso…";
    const resultado = await api.localFiles?.grant?.();
    if (resultado?.ok) estadoArchivos.textContent = "Carpeta conectada. Solo lectura.";
    else if (resultado?.error !== "cancelado") {
      estadoArchivos.textContent = `No se pudo conectar: ${resultado?.error || "error"}`;
    } else estadoArchivos.textContent = "Cancelado.";
    await cargarRaicesArchivos();
  });
  void cargarRaicesArchivos();
  archivosCard.append(notaArchivos, filaArchivos, raicesArchivos);

  // Tareas programadas — solo acciones declarativas; sin código arbitrario.
  const tareasCard = tarjetaSettings("Tareas programadas");
  const notaTareas = document.createElement("p");
  notaTareas.className = "barry-setting-hint";
  notaTareas.textContent = "Abrir una URL, buscar o mostrar un recordatorio. La cola vive en este equipo.";
  const tipoTarea = document.createElement("select");
  tipoTarea.className = "barry-setting-select";
  tipoTarea.setAttribute("aria-label", "Tipo de tarea");
  for (const [valor, etiqueta] of [
    ["open_url", "Abrir URL"],
    ["search", "Buscar en Juxy"],
    ["notify", "Recordatorio"],
  ]) {
    const opcion = document.createElement("option");
    opcion.value = valor;
    opcion.textContent = etiqueta;
    tipoTarea.appendChild(opcion);
  }
  const detalleTarea = document.createElement("input");
  detalleTarea.type = "text";
  detalleTarea.className = "barry-setting-select";
  detalleTarea.placeholder = "https://juxa.io";
  detalleTarea.setAttribute("aria-label", "Detalle de la tarea");
  const minutosTarea = document.createElement("input");
  minutosTarea.type = "number";
  minutosTarea.min = "1";
  minutosTarea.max = String(7 * 24 * 60);
  minutosTarea.value = "5";
  minutosTarea.className = "barry-setting-select";
  minutosTarea.setAttribute("aria-label", "Minutos hasta ejecutar");
  const programarTarea = document.createElement("button");
  programarTarea.type = "button";
  programarTarea.className = "barry-secondary";
  programarTarea.textContent = "Programar";
  const estadoTareas = document.createElement("span");
  estadoTareas.className = "barry-setting-status";
  const listaTareas = document.createElement("div");
  listaTareas.className = "barry-local-roots";
  const ESTADOS_TAREA = {
    pending: "Pendiente",
    running: "Ejecutando",
    done: "Hecha",
    failed: "Fallida",
    cancelled: "Cancelada",
  };
  tipoTarea.addEventListener("change", () => {
    detalleTarea.placeholder =
      tipoTarea.value === "open_url"
        ? "https://juxa.io"
        : tipoTarea.value === "search"
          ? "pregunta para Juxy Search"
          : "mensaje del recordatorio";
  });
  async function cargarTareas() {
    const datos = await api.scheduler?.list?.();
    listaTareas.textContent = "";
    const tareas = datos?.tasks || [];
    if (tareas.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "barry-setting-hint";
      vacio.textContent = "Sin tareas programadas.";
      listaTareas.appendChild(vacio);
      return;
    }
    for (const tarea of tareas) {
      const fila = document.createElement("div");
      fila.className = "barry-setting-row";
      const texto = document.createElement("span");
      const fecha = new Date(tarea.runAt).toLocaleString();
      texto.textContent = `${tarea.label} · ${fecha} · ${ESTADOS_TAREA[tarea.status] || tarea.status}${tarea.lastError ? ` (${tarea.lastError})` : ""}`;
      fila.appendChild(texto);
      if (tarea.status === "pending") {
        const cancelar = document.createElement("button");
        cancelar.type = "button";
        cancelar.className = "barry-secondary";
        cancelar.textContent = "Cancelar";
        cancelar.addEventListener("click", async () => {
          await api.scheduler?.cancel?.(tarea.id);
          await cargarTareas();
        });
        fila.appendChild(cancelar);
      }
      listaTareas.appendChild(fila);
    }
  }
  programarTarea.addEventListener("click", async () => {
    const detalle = detalleTarea.value.trim();
    const payload =
      tipoTarea.value === "open_url"
        ? { url: detalle }
        : tipoTarea.value === "search"
          ? { query: detalle }
          : { message: detalle };
    const resultado = await api.scheduler?.add?.({
      type: tipoTarea.value,
      payload,
      enMinutos: Number(minutosTarea.value),
    });
    estadoTareas.textContent = resultado?.ok
      ? "Tarea programada."
      : `No se pudo programar: ${resultado?.error || "error"}`;
    if (resultado?.ok) detalleTarea.value = "";
    await cargarTareas();
  });
  void cargarTareas();
  tareasCard.append(
    notaTareas,
    tipoTarea,
    detalleTarea,
    minutosTarea,
    programarTarea,
    estadoTareas,
    listaTareas,
  );

  // Dispositivo — id local visible y copiable; sin secreto ni red.
  const dispositivoCard = tarjetaSettings("Dispositivo");
  const notaDispositivo = document.createElement("p");
  notaDispositivo.className = "barry-setting-hint";
  notaDispositivo.textContent = "ID local para emparejar Juxy con tu cuenta o panel. No contiene secretos.";
  const filaDispositivo = document.createElement("div");
  filaDispositivo.className = "barry-setting-inline";
  const codigoDispositivo = document.createElement("code");
  codigoDispositivo.className = "barry-device-id";
  codigoDispositivo.textContent = "…";
  const copiarDispositivo = document.createElement("button");
  copiarDispositivo.type = "button";
  copiarDispositivo.className = "barry-secondary";
  copiarDispositivo.textContent = "Copiar ID";
  const estadoDispositivo = document.createElement("span");
  estadoDispositivo.className = "barry-setting-status";
  api.pairing?.info?.().then((info) => {
    if (info?.deviceId) codigoDispositivo.textContent = info.deviceId;
  }).catch(() => {});
  copiarDispositivo.addEventListener("click", async () => {
    const ok = await api.pairing?.copy?.();
    estadoDispositivo.textContent = ok ? "ID copiado." : "No se pudo copiar.";
  });
  filaDispositivo.append(codigoDispositivo, copiarDispositivo, estadoDispositivo);
  dispositivoCard.append(notaDispositivo, filaDispositivo);

  // Actualizaciones — feed propio por env; sin feed no hay red ni GitHub.
  const actualizacionesCard = tarjetaSettings("Actualizaciones");
  const notaActualizaciones = document.createElement("p");
  notaActualizaciones.className = "barry-setting-hint";
  const estadoActualizaciones = document.createElement("span");
  estadoActualizaciones.className = "barry-setting-status";
  const filaAccionesActualizacion = document.createElement("div");
  filaAccionesActualizacion.className = "barry-setting-row";
  const botonComprobar = document.createElement("button");
  botonComprobar.type = "button";
  botonComprobar.className = "barry-secondary";
  botonComprobar.textContent = "Comprobar ahora";
  const accionActualizacion = document.createElement("button");
  accionActualizacion.type = "button";
  accionActualizacion.className = "barry-primary";
  accionActualizacion.textContent = "Descargar actualización";
  accionActualizacion.hidden = true;
  filaAccionesActualizacion.append(botonComprobar, accionActualizacion);

  let estadoUpdater = { state: "disabled", enabled: false };
  function pintarActualizacion(estado) {
    estadoUpdater = estado || { state: "disabled", enabled: false };
    const deshabilitado = estadoUpdater.state === "disabled" || estadoUpdater.enabled === false;
    botonComprobar.disabled = deshabilitado
      || estadoUpdater.state === "checking"
      || estadoUpdater.state === "downloading";
    accionActualizacion.disabled = false;
    accionActualizacion.hidden = true;

    if (deshabilitado) {
      notaActualizaciones.textContent = "Actualizaciones deshabilitadas: no hay BARRY_UPDATE_FEED configurado. Juxy no consulta GitHub ni descarga nada.";
      botonComprobar.textContent = "Sin feed";
      estadoActualizaciones.textContent = "";
    } else if (estadoUpdater.state === "checking") {
      notaActualizaciones.textContent = "Buscando actualizaciones en el feed de JUXA…";
      botonComprobar.textContent = "Buscando…";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else if (estadoUpdater.state === "available") {
      notaActualizaciones.textContent = `Versión ${estadoUpdater.version || "nueva"} disponible. La descarga la decides tú.`;
      botonComprobar.textContent = "Comprobar ahora";
      accionActualizacion.hidden = false;
      accionActualizacion.textContent = "Descargar actualización";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else if (estadoUpdater.state === "downloading") {
      notaActualizaciones.textContent = `Descargando${Number.isFinite(estadoUpdater.percent) ? ` ${Math.round(estadoUpdater.percent)}%` : "…"}`;
      botonComprobar.textContent = "Comprobar ahora";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else if (estadoUpdater.state === "downloaded") {
      notaActualizaciones.textContent = "Actualización lista. Reinicia e instala cuando quieras.";
      botonComprobar.textContent = "Comprobar ahora";
      accionActualizacion.hidden = false;
      accionActualizacion.textContent = "Reiniciar e instalar";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else if (estadoUpdater.state === "not-available") {
      notaActualizaciones.textContent = "Juxy está al día.";
      botonComprobar.textContent = "Comprobar ahora";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else if (estadoUpdater.state === "error") {
      notaActualizaciones.textContent = `No se pudo actualizar: ${estadoUpdater.error || "error"}`;
      botonComprobar.textContent = "Comprobar ahora";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    } else {
      notaActualizaciones.textContent = "Listo para comprobar el feed de JUXA. Juxy avisa cuando haya una actualización.";
      botonComprobar.textContent = "Comprobar ahora";
      estadoActualizaciones.textContent = estadoUpdater.feed || "";
    }
  }
  botonComprobar.addEventListener("click", async () => {
    botonComprobar.disabled = true;
    pintarActualizacion(await api.updates?.check?.());
  });
  accionActualizacion.addEventListener("click", async () => {
    if (estadoUpdater.state === "available") {
      pintarActualizacion(await api.updates?.download?.());
    } else if (estadoUpdater.state === "downloaded") {
      const ok = await api.updates?.install?.();
      if (!ok) pintarActualizacion({ ...estadoUpdater, state: "error", error: "instalación no disponible" });
    }
  });
  pintarActualizacionActiva = pintarActualizacion;
  void api.updates?.status?.().then(pintarActualizacion).catch(() => {});
  actualizacionesCard.append(
    notaActualizaciones,
    filaAccionesActualizacion,
    estadoActualizaciones,
  );

  // Extensiones — runtime local de content scripts aislados. La UI solo
  // muestra el estado que reporta main; nunca inventa una extensión activa.
  const extensionesCard = tarjetaSettings("Extensiones");
  const notaExtensiones = document.createElement("p");
  notaExtensiones.className = "barry-setting-hint";
  notaExtensiones.textContent =
    "Content scripts aislados por extensión. Solo se ejecutan en páginas HTTP(S) que coincidan con sus match patterns y la política de URL; no hay APIs privilegiadas ni código de extensión en el proceso main.";
  const filaModoDev = document.createElement("label");
  filaModoDev.className = "barry-setting-row";
  const textoModoDev = document.createElement("span");
  textoModoDev.textContent = "Modo desarrollador (instalar carpetas sin empaquetar)";
  const checkModoDev = document.createElement("input");
  checkModoDev.type = "checkbox";
  checkModoDev.id = "settings-extension-developer";
  checkModoDev.addEventListener("change", async () => {
    const resultado = await api.extensions?.setDeveloperMode?.(checkModoDev.checked);
    if (resultado?.ok !== true) {
      estadoExtensiones.textContent = "No se pudo cambiar el modo desarrollador.";
      checkModoDev.checked = !checkModoDev.checked;
    }
    await cargarExtensiones();
  });
  filaModoDev.append(textoModoDev, checkModoDev);
  const filaExtensiones = document.createElement("div");
  filaExtensiones.className = "barry-setting-inline";
  const instalarCarpeta = document.createElement("button");
  instalarCarpeta.type = "button";
  instalarCarpeta.className = "barry-secondary";
  instalarCarpeta.textContent = "Instalar carpeta…";
  const instalarZip = document.createElement("button");
  instalarZip.type = "button";
  instalarZip.className = "barry-secondary";
  instalarZip.textContent = "Instalar ZIP…";
  const abrirCarpetaExtensiones = document.createElement("button");
  abrirCarpetaExtensiones.type = "button";
  abrirCarpetaExtensiones.className = "barry-secondary";
  abrirCarpetaExtensiones.textContent = "Abrir carpeta";
  const abrirMarketplace = document.createElement("button");
  abrirMarketplace.type = "button";
  abrirMarketplace.className = "barry-secondary";
  abrirMarketplace.textContent = "Marketplace…";
  abrirMarketplace.addEventListener("click", () => void api.extensions?.openMarketplace?.());
  const estadoExtensiones = document.createElement("span");
  estadoExtensiones.className = "barry-setting-status";
  filaExtensiones.append(
    abrirMarketplace,
    instalarCarpeta,
    instalarZip,
    abrirCarpetaExtensiones,
    estadoExtensiones,
  );
  const listaExtensiones = document.createElement("div");
  listaExtensiones.className = "barry-extensions";
  const ETIQUETAS_EXTENSION = {
    active: "Activa",
    disabled: "Desactivada",
    error: "Error",
    external: "Activa · externa",
  };

  function detalleResultadoExtension(resultado) {
    return [
      resultado?.detail,
      resultado?.mensaje,
      ...(resultado?.errors || []),
      ...(resultado?.errores || []).map((item) => item?.mensaje || item?.codigo || String(item)),
      ...(resultado?.warnings || []).map((warning) => `Aviso: ${warning}`),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  async function cargarExtensiones() {
    listaExtensiones.textContent = "";
    let datos = null;
    try {
      datos = await api.extensions?.list?.();
    } catch {
      datos = null;
    }
    if (!datos || datos.ok !== true) {
      const error = document.createElement("p");
      error.className = "barry-setting-hint";
      error.textContent = "No se pudo consultar el runtime de extensiones.";
      listaExtensiones.appendChild(error);
      return;
    }
    const modoDesarrollador = datos.developerMode === true;
    checkModoDev.checked = modoDesarrollador;
    instalarCarpeta.disabled = !modoDesarrollador;
    instalarCarpeta.title = modoDesarrollador
      ? "Instalar una carpeta con manifest.json"
      : "Activa el modo desarrollador para instalar carpetas.";
    if (datos.ready === false) {
      estadoExtensiones.textContent = "El runtime de extensiones no está disponible en este arranque.";
    }
    const extensiones = datos.extensions || [];
    if (extensiones.length === 0) {
      const vacio = document.createElement("div");
      vacio.className = "barry-ext-empty";
      const tituloVacio = document.createElement("strong");
      tituloVacio.textContent = "No hay extensiones instaladas.";
      const textoVacio = document.createElement("p");
      textoVacio.className = "barry-setting-hint";
      textoVacio.textContent =
        "Instala una carpeta o un ZIP con manifest.json válido. Puedes activarlas, desactivarlas o eliminarlas desde aquí.";
      vacio.append(tituloVacio, textoVacio);
      listaExtensiones.appendChild(vacio);
      return;
    }
    for (const extension of extensiones) {
      const item = document.createElement("article");
      item.className = "barry-ext-item";
      item.dataset.status = extension.status;
      const cabecera = document.createElement("div");
      cabecera.className = "barry-ext-head";
      const nombre = document.createElement("strong");
      nombre.textContent = extension.name || "Extensión sin nombre";
      const version = document.createElement("span");
      version.className = "barry-ext-version";
      version.textContent = `v${extension.version || "?"}`;
      const estado = document.createElement("span");
      estado.className = `barry-ext-badge is-${extension.status}`;
      estado.textContent = ETIQUETAS_EXTENSION[extension.status] || extension.status;
      cabecera.append(nombre, version, estado);
      item.appendChild(cabecera);

      if (extension.description) {
        const descripcion = document.createElement("p");
        descripcion.className = "barry-setting-hint";
        descripcion.textContent = extension.description;
        item.appendChild(descripcion);
      }

      const permisos = [
        ...(extension.permissions || []),
        ...(extension.hostPermissions || []).map((host) => `host: ${host}`),
      ];
      const detallePermisos = new Map(
        (extension.permissionDetails || []).map((permiso) => [permiso.id, permiso]),
      );
      if (permisos.length > 0) {
        const filaPermisos = document.createElement("div");
        filaPermisos.className = "barry-ext-perms";
        for (const permiso of permisos.slice(0, 24)) {
          const chip = document.createElement("span");
          chip.className = "barry-ext-chip";
          const info = detallePermisos.get(permiso);
          chip.textContent = info ? `${info.etiqueta} · ${info.riesgo}` : permiso;
          chip.dataset.risk = info?.riesgo || "";
          chip.title = info
            ? `${info.descripcion} (declarado; este runtime no expone la API)`
            : "Permiso o sitio declarado en el manifest.";
          filaPermisos.appendChild(chip);
        }
        if (permisos.length > 24) {
          const resto = document.createElement("span");
          resto.className = "barry-ext-chip";
          resto.textContent = `+${permisos.length - 24} más`;
          filaPermisos.appendChild(resto);
        }
        item.appendChild(filaPermisos);
      } else {
        const sinPermisos = document.createElement("p");
        sinPermisos.className = "barry-setting-hint";
        sinPermisos.textContent = "Sin permisos declarados en el manifest.";
        item.appendChild(sinPermisos);
      }

      if (extension.warnings?.length) {
        const avisos = document.createElement("p");
        avisos.className = "barry-ext-warning";
        avisos.textContent = `Avisos: ${extension.warnings.join(", ")}`;
        item.appendChild(avisos);
      }
      if (extension.actionTitle) {
        const accion = document.createElement("p");
        accion.className = "barry-setting-hint";
        accion.textContent = `Acción declarada: ${extension.actionTitle} (sin popup en este runtime).`;
        item.appendChild(accion);
      }
      if (extension.error) {
        const error = document.createElement("p");
        error.className = "barry-ext-error";
        error.textContent = `Último error de inyección: ${extension.error}`;
        item.appendChild(error);
      }
      if (extension.status === "external") {
        const externa = document.createElement("p");
        externa.className = "barry-setting-hint";
        externa.textContent = "Cargada fuera de este panel; se gestiona en el runtime, no aquí.";
        item.appendChild(externa);
      }

      const acciones = document.createElement("div");
      acciones.className = "barry-ext-actions";
      if (extension.managed !== false && extension.key) {
        const alternar = document.createElement("button");
        alternar.type = "button";
        alternar.className = "barry-secondary";
        if (extension.status === "active") {
          alternar.textContent = "Desactivar";
          alternar.addEventListener("click", async () => {
            estadoExtensiones.textContent = "Desactivando…";
            const resultado = await api.extensions?.setEnabled?.(extension.key, false);
            estadoExtensiones.textContent = resultado?.ok
              ? "Extensión desactivada."
              : `No se pudo desactivar: ${detalleResultadoExtension(resultado) || resultado?.error || "error"}`;
            await cargarExtensiones();
          });
        } else {
          alternar.textContent = extension.status === "error" ? "Reintentar" : "Activar";
          alternar.addEventListener("click", async () => {
            estadoExtensiones.textContent = "Activando…";
            const resultado = await api.extensions?.setEnabled?.(extension.key, true);
            estadoExtensiones.textContent = resultado?.ok
              ? "Extensión activada."
              : `No se pudo activar: ${detalleResultadoExtension(resultado) || resultado?.error || "error"}`;
            await cargarExtensiones();
          });
        }
        const eliminar = document.createElement("button");
        eliminar.type = "button";
        eliminar.className = "barry-secondary";
        eliminar.textContent = "Eliminar";
        eliminar.addEventListener("click", async () => {
          estadoExtensiones.textContent = "Eliminando…";
          const resultado = await api.extensions?.remove?.(extension.key);
          estadoExtensiones.textContent =
            resultado?.error === "cancelado"
              ? ""
              : resultado?.ok
                ? "Extensión eliminada."
                : `No se pudo eliminar: ${detalleResultadoExtension(resultado) || resultado?.error || "error"}`;
          await cargarExtensiones();
        });
        acciones.append(alternar, eliminar);
      }
      item.appendChild(acciones);
      listaExtensiones.appendChild(item);
    }
  }

  async function manejarInstalacionExtension(resultado) {
    if (resultado?.ok) {
      estadoExtensiones.textContent = `Instalada: ${resultado.extension?.name || "extensión"} v${resultado.extension?.version || "?"}.`;
    } else if (resultado?.error === "cancelado") {
      estadoExtensiones.textContent = "";
    } else {
      const detalle = detalleResultadoExtension(resultado);
      estadoExtensiones.textContent = `No se pudo instalar: ${detalle || resultado?.error || "error"}`;
    }
    await cargarExtensiones();
  }

  instalarCarpeta.addEventListener("click", async () => {
    estadoExtensiones.textContent = "Esperando carpeta…";
    await manejarInstalacionExtension(await api.extensions?.installFolder?.());
  });
  instalarZip.addEventListener("click", async () => {
    estadoExtensiones.textContent = "Esperando ZIP…";
    await manejarInstalacionExtension(await api.extensions?.installZip?.());
  });
  abrirCarpetaExtensiones.addEventListener("click", async () => {
    const resultado = await api.extensions?.openFolder?.();
    estadoExtensiones.textContent = resultado?.ok
      ? "Carpeta de extensiones abierta."
      : `No se pudo abrir: ${resultado?.detail || resultado?.error || "error"}`;
  });
  void cargarExtensiones();
  extensionesCard.append(notaExtensiones, filaModoDev, filaExtensiones, listaExtensiones);

  // Atajos.
  const atajos = tarjetaSettings("Atajos");
  for (const [tecla, accion] of [
    ["⌘L", "Abrir ubicación"],
    ["⌘T", "Nueva pestaña"],
    ["⌘W", "Cerrar pestaña"],
    ["⌘R", "Recargar"],
    ["⌘[ / ⌘]", "Atrás / adelante"],
    ["⌘⇧M", "Menú de Juxy"],
    ["⌘⇧J", "Mostrar u ocultar Juxy"],
    ["⌘,", "Ajustes"],
  ]) {
    const filaAtajo = document.createElement("div");
    filaAtajo.className = "barry-setting-row";
    filaAtajo.innerHTML = `<span>${accion}</span><kbd>${tecla}</kbd>`;
    atajos.appendChild(filaAtajo);
  }

  // Acerca de.
  const acerca = tarjetaSettings("Acerca de");
  const version = document.createElement("p");
  version.className = "barry-setting-hint";
  version.textContent = "Juxy by JUXA · navegador de trabajo · JX Labs.";
  acerca.appendChild(version);

  // Sincronizar entre dispositivos (E2E: el servidor nunca ve los favoritos).
  const syncCard = tarjetaSettings("Sincronizar entre dispositivos");
  const notaSync = document.createElement("p");
  notaSync.className = "barry-setting-hint";
  notaSync.textContent =
    "Cifrado extremo-a-extremo: el servidor nunca ve tus favoritos. Usa el mismo código en tus equipos.";
  const filaSync = document.createElement("div");
  filaSync.className = "barry-account-row";
  const inputSync = document.createElement("input");
  inputSync.type = "text";
  inputSync.className = "barry-setting-select";
  inputSync.id = "settings-sync-codigo";
  inputSync.placeholder = "Código de emparejamiento (ej. ABCD-EFGH)";
  inputSync.setAttribute("aria-label", "Código de emparejamiento");
  const btnEmparejar = document.createElement("button");
  btnEmparejar.type = "button";
  btnEmparejar.className = "barry-primary";
  btnEmparejar.textContent = "Emparejar";
  const btnSyncAhora = document.createElement("button");
  btnSyncAhora.type = "button";
  btnSyncAhora.className = "barry-secondary";
  btnSyncAhora.textContent = "Sincronizar ahora";
  const btnDesemparejar = document.createElement("button");
  btnDesemparejar.type = "button";
  btnDesemparejar.className = "barry-secondary";
  btnDesemparejar.textContent = "Desconectar";
  const estadoSync = document.createElement("span");
  estadoSync.className = "barry-setting-hint";
  estadoSync.id = "settings-sync-estado";
  const dispositivosSync = document.createElement("p");
  dispositivosSync.className = "barry-setting-hint";
  dispositivosSync.id = "settings-sync-dispositivos";
  const btnCambiar = document.createElement("button");
  btnCambiar.type = "button";
  btnCambiar.className = "barry-secondary";
  btnCambiar.textContent = "Cambiar código";
  const chkHistorial = document.createElement("input");
  chkHistorial.type = "checkbox";
  chkHistorial.id = "settings-sync-history";
  chkHistorial.addEventListener("change", async () => {
    await api.settings?.setSyncHistory?.(chkHistorial.checked);
  });
  const filaHistorial = document.createElement("label");
  filaHistorial.className = "barry-setting-hint";
  filaHistorial.htmlFor = "settings-sync-history";
  filaHistorial.append(chkHistorial, document.createTextNode(" Sincronizar también el historial (opt-in)"));
  void api.settings?.get?.().then((s) => { chkHistorial.checked = s?.syncHistory === true; }).catch(() => {});
  const btnGenerar = document.createElement("button");
  btnGenerar.type = "button";
  btnGenerar.className = "barry-secondary";
  btnGenerar.textContent = "Generar código (para otro equipo)";
  const imgQr = document.createElement("img");
  imgQr.id = "settings-sync-qr";
  imgQr.alt = "QR de emparejamiento";
  imgQr.width = 160;
  imgQr.height = 160;
  imgQr.hidden = true;
  filaSync.append(inputSync, btnEmparejar, btnSyncAhora, btnDesemparejar);
  syncCard.append(notaSync, filaSync, estadoSync, btnCambiar, dispositivosSync, filaHistorial, btnGenerar, imgQr);
  btnGenerar.addEventListener("click", async () => {
    const r = await api.sync?.generar?.();
    if (!r || r.error) {
      estadoSync.textContent = `Error: ${r?.error || "no disponible"}`;
      return;
    }
    if (r.qr) {
      imgQr.src = r.qr;
      imgQr.hidden = false;
    }
    await refrescarSync();
  });

  async function refrescarSync() {
    try {
      const e = await api.sync?.estado?.();
      if (!e || e.error) {
        estadoSync.textContent = "Sync no disponible en este equipo.";
        dispositivosSync.textContent = "";
      } else if (e.emparejado) {
        estadoSync.textContent = `Emparejado (${e.codigo}). Usa «Sincronizar ahora».`;
        const d = await api.sync?.dispositivos?.();
        dispositivosSync.textContent =
          Array.isArray(d) && d.length
            ? `Dispositivos vinculados: ${d.length}.`
            : "Dispositivos vinculados: 0 (aún no sincronizó otro equipo).";
        const q = await api.sync?.qr?.();
        if (q?.qr) {
          imgQr.src = q.qr;
          imgQr.hidden = false;
        }
      } else {
        estadoSync.textContent = "Sin emparejar.";
        dispositivosSync.textContent = "";
      }
    } catch {
      estadoSync.textContent = "Sync no disponible.";
    }
  }
  btnEmparejar.addEventListener("click", async () => {
    const r = await api.sync?.emparejar?.(inputSync.value);
    if (!r || r.error) {
      estadoSync.textContent =
        r?.error === "codigo_corto" ? "El código debe tener al menos 8 caracteres." : `Error: ${r?.error || "no disponible"}`;
      return;
    }
    inputSync.value = "";
    await refrescarSync();
  });
  btnSyncAhora.addEventListener("click", async () => {
    estadoSync.textContent = "Sincronizando…";
    const r = await api.sync?.ahora?.();
    estadoSync.textContent = r?.error ? `Error: ${r.error}` : `Sincronizado: ${r.total} ítems (${r.agregados} nuevos, ${r.borrados} borrados).`;
    await refrescarSync();
  });
  btnDesemparejar.addEventListener("click", async () => {
    await api.sync?.desemparejar?.();
    await refrescarSync();
  });
  btnCambiar.addEventListener("click", async () => {
    // Cambiar código = nuevo buzón+clave (revoca los equipos previos).
    await api.sync?.desemparejar?.();
    await refrescarSync();
    inputSync.focus();
  });
  void refrescarSync();

  const publicidad = tarjetaSettings("Publicidad");
  const chkPub = document.createElement("input");
  chkPub.type = "checkbox";
  chkPub.id = "settings-sponsored-newtab";
  chkPub.addEventListener("change", async () => { await api.settings?.setSponsoredNewTab?.(chkPub.checked); });
  const filaPub = document.createElement("label");
  filaPub.className = "barry-setting-hint";
  filaPub.htmlFor = "settings-sponsored-newtab";
  filaPub.append(chkPub, document.createTextNode(" Mostrar patrocinadores en la nueva pestaña (opt-in; nunca en Pro)"));
  publicidad.append(filaPub);
  void api.settings?.get?.().then((st) => { chkPub.checked = st?.sponsoredNewTab === true; }).catch(() => {});

  body.append(
    cuenta,
    perfil,
    publicidad,
    syncCard,
    apariencia,
    busqueda,
    privacidad,
    permisos,
    passwords,
    archivosCard,
    tareasCard,
    dispositivoCard,
    actualizacionesCard,
    extensionesCard,
    idioma,
    accesibilidad,
    inicio,
    politicaCard,
    atajos,
    acerca,
  );
}

async function abrirAjustesModal() {
  cerrarSugerencias();
  if (!$("drawer").hidden) $("drawer").hidden = true;
  const data = await api.panel.open("settings");
  pintarSettings(data);
  $("settings-modal").hidden = false;
  $("settings-close").focus();
  void api.info?.().then((info) => {
    const version = $("settings-version");
    if (version && info?.version) {
      version.textContent = `Juxy by JUXA · v${info.version}`;
    }
  });
}

async function cerrarAjustes() {
  if ($("settings-modal").hidden) return;
  limpiarTemporizadoresPasswords();
  $("settings-modal").hidden = true;
  pintarActualizacionActiva = null;
  await api.panel.close();
  $("settings").focus();
}

function atraparFocoModal(event) {
  const modal = $("settings-modal");
  if (modal.hidden || event.key !== "Tab") return;
  const focusables = [...modal.querySelectorAll(
    'button, select, input, a[href], [tabindex]:not([tabindex="-1"])',
  )].filter((el) => !el.disabled && el.offsetParent !== null);
  if (focusables.length === 0) return;
  const primero = focusables[0];
  const ultimo = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === primero) {
    event.preventDefault();
    ultimo.focus();
  } else if (!event.shiftKey && document.activeElement === ultimo) {
    event.preventDefault();
    primero.focus();
  }
}

async function iniciar() {
  aplicarTema(temaGuardado(), false);
  // Aplicar la preferencia guardada antes del primer repintado del strip.
  try {
    if (localStorage.getItem("barry-reduce-motion") === "yes") {
      document.documentElement.dataset.reduceMotion = "true";
    }
  } catch { /* sin storage */ }
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", actualizarBotonTema);
  aplicarEstado(await api.tabs.list());
  api.tabs.onUpdate(aplicarEstado);
  // Estado del updater en vivo (chequeo periódico, descarga, listo para reiniciar).
  api.updates?.onUpdate?.((estado) => pintarActualizacionActiva?.(estado));

  $("omnibox").addEventListener("submit", async (event) => {
    event.preventDefault();
    const opcion = opcionesSugeridas()[sugerenciaActiva] || null;
    cerrarSugerencias();
    // Devuelve el foco a la página para que el omnibox muestre la URL final.
    $("url").blur();
    await api.navigate(opcion?.url || opcion?.consulta || $("url").value);
  });

  const omniboxInput = $("url");
  omniboxInput.addEventListener("focus", () => programarSugerencias(0));
  omniboxInput.addEventListener("input", () => programarSugerencias(60));
  omniboxInput.addEventListener("keydown", (event) => {
    const opciones = opcionesSugeridas();
    if (event.key === "ArrowDown") {
      if (!sugerenciasAbiertas) {
        if (omniboxInput.value.trim()) {
          event.preventDefault();
          void actualizarSugerencias().then(() => marcarSugerenciaActiva(0));
        }
        return;
      }
      event.preventDefault();
      marcarSugerenciaActiva(sugerenciaActiva < opciones.length - 1 ? sugerenciaActiva + 1 : 0);
      return;
    }
    if (event.key === "ArrowUp") {
      if (!sugerenciasAbiertas) return;
      event.preventDefault();
      marcarSugerenciaActiva(sugerenciaActiva > 0 ? sugerenciaActiva - 1 : opciones.length - 1);
      return;
    }
    if (event.key === "Enter" && sugerenciasAbiertas && sugerenciaActiva >= 0) {
      event.preventDefault();
      void activarSugerencia(opciones[sugerenciaActiva]);
      return;
    }
    if (event.key === "Escape" && sugerenciasAbiertas) {
      event.preventDefault();
      event.stopPropagation();
      cerrarSugerencias();
      return;
    }
    if (event.key === "Tab" && sugerenciasAbiertas) cerrarSugerencias();
  });
  window.addEventListener("blur", cerrarSugerencias);
  document.addEventListener("pointerdown", (event) => {
    if (sugerenciasAbiertas && !event.target.closest(".barry-omnibox-wrap")) cerrarSugerencias();
  });
  // Al volver al campo o al botón, ninguna fila del listbox queda seleccionada.
  $("omnibox").addEventListener("pointerenter", () => {
    if (sugerenciasAbiertas) marcarSugerenciaActiva(-1);
  });

  $("back").addEventListener("click", () => api.back());
  $("forward").addEventListener("click", () => api.forward());
  $("reload").addEventListener("click", () => {
    const r = $("reload");
    if (r && r.classList.contains("is-loading")) api.stop?.();
    else api.reload();
  });
  // Chrome parity: atrás/adelante deshabilitados sin historial; recargar↔detener.
  api.onNavState?.((s) => {
    const back = $("back"), fwd = $("forward"), reload = $("reload");
    if (back) back.disabled = !s.canGoBack;
    if (fwd) fwd.disabled = !s.canGoForward;
    if (reload) {
      reload.classList.toggle("is-loading", Boolean(s.loading));
      const label = s.loading ? "Detener" : "Recargar";
      reload.setAttribute("aria-label", label);
      reload.title = label;
    }
  });
  $("bookmark").addEventListener("click", async () => {
    const tab = activa();
    if (!tab) return;
    const resultado = await api.bookmarks?.toggle({ url: tab.url, title: tab.title });
    if (resultado?.changed) void actualizarEstrella();
  });
  $("history").addEventListener("click", () => void abrirDrawer("history"));
  $("downloads").addEventListener("click", () => void abrirDrawer("downloads"));

  // Buscar en pestañas (Cmd/Ctrl+Shift+A): overlay con filtro y Enter.
  window.barry?.tabs?.onSearch?.(() => {
    const overlay = document.createElement("div");
    overlay.className = "tab-search";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Buscar en pestañas");
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Buscar en pestañas…";
    input.setAttribute("aria-label", "Buscar en pestañas");
    const lista = document.createElement("div");
    lista.className = "tab-search-list";
    overlay.append(input, lista);
    document.body.appendChild(overlay);
    const todas = () => [...document.querySelectorAll(".barry-tab")];
    const pintar = (filtro) => {
      lista.textContent = "";
      for (const tab of todas()) {
        const texto = tab.textContent || "";
        if (filtro && !texto.toLowerCase().includes(filtro.toLowerCase())) continue;
        const b = document.createElement("button");
        b.type = "button";
        b.role = "option";
        b.textContent = texto;
        b.addEventListener("click", () => { tab.click(); overlay.remove(); });
        lista.appendChild(b);
      }
    };
    input.addEventListener("input", () => pintar(input.value));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const primero = lista.querySelector("button");
        if (primero) primero.click();
      } else if (e.key === "Escape") overlay.remove();
    });
    pintar("");
    input.focus();
  });
  $("settings").addEventListener("click", () => void abrirAjustesModal());
  $("account").addEventListener("click", () =>
    void (api.login ? api.login() : api.tabs.new(JXMAIL_URL)),
  );
  $("menu").addEventListener("click", () => {
    cerrarSugerencias();
    void api.menu.open();
  });
  $("theme").addEventListener("click", () => {
    aplicarTema(temaEfectivo() === "dark" ? "light" : "dark");
  });
  const findBar = $("find");
  const findInput = $("find-input");
  const findCount = $("find-count");
  const findPrev = $("find-prev");
  const findNext = $("find-next");
  const findClose = $("find-close");
  function abrirFind() {
    if (!findBar) return;
    findBar.hidden = false;
    findInput?.focus();
    findInput?.select();
  }
  function cerrarFind() {
    if (!findBar) return;
    findBar.hidden = true;
    void api.stopFind?.();
  }
  findInput?.addEventListener("input", () => {
    const q = findInput.value.trim();
    if (!q) { if (findCount) findCount.textContent = ""; void api.stopFind?.(); return; }
    void api.find?.(q);
  });
  findPrev?.addEventListener("click", () => void api.find?.(findInput.value, false));
  findNext?.addEventListener("click", () => void api.find?.(findInput.value, true));
  findClose?.addEventListener("click", cerrarFind);
  const autofillBar = $("autofill");
  const autofillUsar = $("autofill-usar");
  const autofillCerrar = $("autofill-cerrar");
  let autofillEntrada = null;
  async function refrescarAutofill() {
    if (!autofillBar) return;
    const entradas = await api.autofill?.list?.();
    autofillEntrada = Array.isArray(entradas) && entradas.length ? entradas[0] : null;
    autofillBar.hidden = !autofillEntrada;
  }
  autofillUsar?.addEventListener("click", async () => {
    if (!autofillEntrada) return;
    await api.autofill?.fill?.(autofillEntrada.id);
    if (autofillBar) autofillBar.hidden = true;
  });
  autofillCerrar?.addEventListener("click", () => { if (autofillBar) autofillBar.hidden = true; });
  api.tabs.onUpdate(() => void refrescarAutofill());
  void refrescarAutofill();

  const qrModal = $("qr-modal");
  const qrImg = $("qr-img");
  const qrUrl = $("qr-url");
  const qrCopy = $("qr-copy");
  const qrClose = $("qr-close");
  async function abrirQr() {
    if (!qrModal) return;
    const url = activa()?.url || "";
    const data = await api.qr?.();
    if (!data) return;
    if (qrImg) qrImg.src = data;
    if (qrUrl) qrUrl.textContent = url;
    qrModal.hidden = false;
  }
  function cerrarQr() { if (qrModal) qrModal.hidden = true; }
  qrClose?.addEventListener("click", cerrarQr);
  qrCopy?.addEventListener("click", () => { const t = activa(); if (t) void navigator.clipboard.writeText(t.url); });
  qrModal?.addEventListener("click", (e) => { if (e.target === qrModal) cerrarQr(); });
  api.onQrOpen?.(() => void abrirQr());
  api.onPolicyBlocked?.((data) => {
    const aviso = document.getElementById("policy-aviso");
    if (!aviso) return;
    aviso.textContent = `Bloqueado por la política de tu organización: ${data?.motivo || "restricción"}`;
    aviso.hidden = false;
    setTimeout(() => { aviso.hidden = true; }, 5000);
  });
  api.onFindOpen?.(() => abrirFind());
  api.onFind?.((r) => {
    if (!findCount) return;
    findCount.textContent = r?.total ? `${r.activo}/${r.total}` : "0/0";
  });
  api.passwords?.onLocked?.(() => {
    if (!$("settings-modal").hidden) void abrirAjustesModal();
  });
  let ultimoToqueBoveda = 0;
  const tocarActividadBoveda = () => {
    const ahora = Date.now();
    if (ahora - ultimoToqueBoveda < 30000) return;
    ultimoToqueBoveda = ahora;
    void api.passwords?.touch?.();
  };
  document.addEventListener("pointerdown", tocarActividadBoveda, { passive: true });
  document.addEventListener("keydown", tocarActividadBoveda);
  document.addEventListener("keydown", (event) => {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "f") { event.preventDefault(); abrirFind(); return; }
    if (mod && event.key.toLowerCase() === "k") { event.preventDefault(); abrirPaleta(); return; }
    if (event.key === "Escape" && findBar && !findBar.hidden) { event.preventDefault(); cerrarFind(); return; }
    if (mod && (event.key === "+" || event.key === "=")) { event.preventDefault(); void api.setZoom?.(0.5); return; }
    if (mod && event.key === "-") { event.preventDefault(); void api.setZoom?.(-0.5); return; }
    if (mod && event.key === "0") { event.preventDefault(); void api.setZoom?.("reset"); return; }
    if (mod && event.key.toLowerCase() === "p") { event.preventDefault(); void api.print?.(); return; }
    if (mod && event.key.toLowerCase() === "s") { event.preventDefault(); void api.savePage?.(); }
  });

  // Paleta de comandos (Cmd/Ctrl+K)
  const paletteEl = $("palette");
  const paletteInput = $("palette-input");
  const paletteList = $("palette-list");
  let paletteSel = 0;
  let paletteItems = [];
  function marcarPaleta() {
    [...paletteList.children].forEach((li, i) => li.setAttribute("aria-selected", i === paletteSel ? "true" : "false"));
  }
  async function pintarPaleta(q) {
    paletteItems = (await api.palette.list(q)) || [];
    paletteSel = 0;
    paletteList.innerHTML = "";
    paletteItems.forEach((a, i) => {
      const li = document.createElement("li");
      li.textContent = a.label;
      li.setAttribute("role", "option");
      li.addEventListener("click", () => ejecutarPaleta(i));
      paletteList.appendChild(li);
    });
    marcarPaleta();
  }
  function ejecutarPaleta(i) {
    const a = paletteItems[i];
    if (!a) return;
    cerrarPaleta();
    void api.palette.ejecutar(a.id);
  }
  function abrirPaleta() {
    if (!paletteEl) return;
    paletteEl.hidden = false;
    paletteInput.value = "";
    void pintarPaleta("");
    paletteInput.focus();
  }
  function cerrarPaleta() { if (paletteEl) paletteEl.hidden = true; }
  if (paletteInput) {
    paletteInput.addEventListener("input", () => void pintarPaleta(paletteInput.value));
    paletteInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); cerrarPaleta(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); paletteSel = Math.min(paletteItems.length - 1, paletteSel + 1); marcarPaleta(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); paletteSel = Math.max(0, paletteSel - 1); marcarPaleta(); }
      else if (e.key === "Enter") { e.preventDefault(); ejecutarPaleta(paletteSel); }
    });
  }
  $("settings-close").addEventListener("click", () => void cerrarAjustes());
  document.querySelectorAll("[data-settings-close]").forEach((el) => {
    el.addEventListener("click", () => void cerrarAjustes());
  });
  // Modo lectura: overlay con el artículo extraído por el proceso main.
  const readerModal = $("reader-modal");
  function cerrarReader() {
    if (readerModal) readerModal.hidden = true;
    void api.reader?.close?.();
  }
  function pintarReader(data) {
    if (!readerModal) return;
    const titulo = $("reader-title");
    const meta = $("reader-meta");
    const contenido = $("reader-content");
    if (titulo) titulo.textContent = data?.titulo || "Artículo";
    if (meta) meta.textContent = data ? [data.autor, data.host].filter(Boolean).join(" · ") || "Modo lectura" : "";
    if (data?.noDisponible) contenido.textContent = "El modo lectura está disponible en páginas web (http/https).";
    else if (data?.sinContenido) contenido.textContent = "No se pudo extraer un artículo de esta página.";
    else if (data?.error) contenido.textContent = "No se pudo abrir el modo lectura.";
    else contenido.innerHTML = data?.html || "<p>Sin contenido.</p>";
    readerModal.hidden = false;
  }
  $("reader-close")?.addEventListener("click", cerrarReader);
  document.querySelectorAll("[data-reader-close]").forEach((el) => {
    el.addEventListener("click", cerrarReader);
  });
  api.reader?.onShow?.(pintarReader);
  if (api.theme) {
    void api.theme().then((t) => {
      if (t?.dark !== undefined) document.documentElement.dataset.theme = t.dark ? "dark" : "light";
    }).catch(() => {});
    api.onTheme?.((t) => {
      document.documentElement.dataset.theme = t?.dark ? "dark" : "light";
    });
  }
  if (api.cuenta) void api.cuenta().then(pintarCuentaJxmail).catch(() => {});
  api.onCuenta?.(pintarCuentaJxmail);
  api.panel.onOpenRequest((kind) => {
    if (kind === "settings") void abrirAjustesModal();
    else void abrirDrawer(kind);
  });
  $("drawer-close").addEventListener("click", () => void cerrarDrawer());
  api.panel.onUpdate((data) => {
    if (data.kind === "settings" && !$("settings-modal").hidden) {
      pintarSettings(data);
    } else if (!$("drawer").hidden && data.kind) {
      pintarDrawer(data.kind, data);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!$("settings-modal").hidden) {
        void cerrarAjustes();
        return;
      }
      if (!$("drawer").hidden) {
        void cerrarDrawer();
        return;
      }
      if (!$("reader-modal").hidden) {
        cerrarReader();
        return;
      }
    }
    if (!$("settings-modal").hidden) {
      atraparFocoModal(event);
    }
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    if (event.shiftKey && event.key.toLowerCase() === "m") {
      event.preventDefault();
      void api.menu.open();
      return;
    }
    if (event.key.toLowerCase() === "l") {
      event.preventDefault();
      $("url").focus();
      $("url").select();
    } else if (event.key.toLowerCase() === "t") {
      event.preventDefault();
      api.tabs.new();
    } else if (event.key.toLowerCase() === "w") {
      event.preventDefault();
      if (activeId) api.tabs.close(activeId);
    }
  });
}

iniciar().catch((error) => {
  console.error("Juxy shell no pudo iniciar", error);
});
