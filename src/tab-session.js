"use strict";

/**
 * Serialización de la sesión de pestañas (clean-room, sin dependencias).
 *
 * Añade pinned/grupo/muted a la sesión persistida y es compatible con el
 * formato legado `{ urls, activeIndex }` (solo URLs) que escribía la app
 * antes de esta auditoría. Las pestañas de incógnito nunca se persisten.
 *
 * Funciones puras: no tocan disco ni Electron; se prueban en `tab-session.test.js`.
 */

const GRUPOS_VALIDOS = new Set(["azul", "verde", "amarillo", "rojo", "morado", "gris"]);

function esUrlPersistible(url) {
  return /^https?:|^file:/i.test(String(url || ""));
}

function grupoValido(grupo) {
  return GRUPOS_VALIDOS.has(grupo) ? grupo : null;
}

/**
 * Convierte la lista viva de tabs (con id/privada/muted resueltos) en el
 * documento JSON que se escribe en `session-restore.json`.
 * @param {Array<{id:string,url:string,privada?:boolean,pinned?:boolean,grupo?:string|null,muted?:boolean}>} tabs
 * @param {string|null} activeId
 */
function serializar(tabs, activeId) {
  const lista = [];
  let activeIndex = 0;
  for (const t of tabs || []) {
    if (t.privada || !esUrlPersistible(t.url)) continue;
    if (t.id === activeId) activeIndex = lista.length;
    lista.push({
      url: t.url,
      pinned: Boolean(t.pinned),
      grupo: grupoValido(t.grupo),
      muted: Boolean(t.muted),
    });
  }
  return { tabs: lista, activeIndex };
}

/**
 * Normaliza el JSON leído (o el legado `{urls, activeIndex}`) a la forma
 * canónica `{ tabs: [{url,pinned,grupo,muted}], activeIndex }`. Devuelve
 * `null` si el documento no es usable.
 */
function normalizar(datos) {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  // Compatibilidad con sesiones anteriores (solo URLs).
  if (Array.isArray(datos.urls)) {
    return {
      tabs: datos.urls
        .filter((url) => esUrlPersistible(url))
        .map((url) => ({ url, pinned: false, grupo: null, muted: false })),
      activeIndex: Number.isInteger(datos.activeIndex) ? datos.activeIndex : 0,
    };
  }
  if (!Array.isArray(datos.tabs)) return null;
  const tabs = datos.tabs
    .filter((t) => t && esUrlPersistible(t.url))
    .map((t) => ({
      url: t.url,
      pinned: Boolean(t.pinned),
      grupo: grupoValido(t.grupo),
      muted: Boolean(t.muted),
    }));
  return { tabs, activeIndex: Number.isInteger(datos.activeIndex) ? datos.activeIndex : 0 };
}

/**
 * Validación de forma de bounds de ventana (sin depender de Electron `screen`):
 * números finitos, dimensiones positivas. La validación de que queden dentro de
 * un monitor la hace `main.js` con `boundsValidos` antes de restaurar.
 */
function esBoundsVentana(bounds) {
  if (!bounds || typeof bounds !== "object" || Array.isArray(bounds)) return false;
  const { x, y, width, height } = bounds;
  if (![x, y, width, height].every((n) => Number.isFinite(n))) return false;
  return width > 0 && height > 0;
}

/**
 * Serializa MÚLTIPLES ventanas (cada una con sus tabs, pestaña activa y bounds)
 * en el documento persistido `{ version: 2, windows: [...] }`. Las pestañas de
 * incógnito y las URLs no persistibles se omiten (lo hace `serializar`); una
 * ventana puede quedar con `tabs: []` y aun así conservar sus bounds.
 * @param {Array<{bounds?:object,tabs:Array,activeId:string|null}>} ventanas
 */
function serializarVentanas(ventanas) {
  const windows = [];
  for (const w of ventanas || []) {
    if (!w || !Array.isArray(w.tabs)) continue;
    const doc = serializar(w.tabs, w.activeId);
    windows.push({
      bounds: esBoundsVentana(w.bounds) ? w.bounds : null,
      tabs: doc.tabs,
      activeIndex: doc.activeIndex,
    });
  }
  return { version: 2, windows };
}

/**
 * Normaliza el documento persistido de ventanas a un array
 * `[{ bounds, tabs, activeIndex }]`, o `null` si no es usable. Compatible con el
 * formato multi-ventana `{ version, windows }` y con el legado de una sola
 * ventana `{ tabs, activeIndex }` / `{ urls, activeIndex }`.
 */
function normalizarVentanas(datos) {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  if (Array.isArray(datos.windows)) {
    const windows = [];
    for (const w of datos.windows) {
      const doc = normalizar(w);
      if (!doc) continue;
      windows.push({
        bounds: esBoundsVentana(w && w.bounds) ? w.bounds : null,
        tabs: doc.tabs,
        activeIndex: doc.activeIndex,
      });
    }
    return windows.length ? windows : null;
  }
  // Legado de una sola ventana.
  const doc = normalizar(datos);
  if (!doc) return null;
  return [{ bounds: null, tabs: doc.tabs, activeIndex: doc.activeIndex }];
}

module.exports = {
  serializar,
  normalizar,
  serializarVentanas,
  normalizarVentanas,
  esUrlPersistible,
  esBoundsVentana,
  grupoValido,
  GRUPOS_VALIDOS,
};
