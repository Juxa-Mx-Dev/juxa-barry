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

module.exports = { serializar, normalizar, esUrlPersistible, grupoValido, GRUPOS_VALIDOS };
