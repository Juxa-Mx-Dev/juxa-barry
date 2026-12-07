"use strict";

/**
 * Manager de sync (proceso principal del app). Une:
 *   - `sync-service` (E2E: pairing por código + AES-GCM + LWW)
 *   - `bookmarks` (favoritos locales)
 *   - `storage` (persistencia del código: settings)
 *
 * Expone `estado/emparejar/desemparejar/sincronizar` para IPC. Dependencias
 * inyectables (`fetchImpl`, `bookmarks`, `storage`, `ahora`, `deviceId`) para
 * probar sin red ni Electron.
 */
const { crearSyncService } = require("./sync-service");
const { normalizarCodigo } = require("./sync-e2e");

// Servicio de búsqueda (donde vive /sync). Override por env en producción.
const SYNC_URL_DEFECTO =
  process.env.JUXY_SYNC_URL || "https://juxa-barry-search-staging-571188952452.us-central1.run.app";

function crearSyncManager({ baseUrl = SYNC_URL_DEFECTO, deviceId, bookmarks, history, fetchImpl = fetch, ahora = Date.now, storage } = {}) {
  let codigo = String(storage?.get?.() || "");
  let servicio = null;

  function crear() {
    servicio = crearSyncService({ baseUrl, deviceId, fetchImpl, ahora });
    servicio.emparejar(codigo);
  }
  if (codigo) crear();

  function enmascarar(c) {
    return c.length <= 4 ? "••••" : `••••${c.slice(-4)}`;
  }

  function estado() {
    return { emparejado: Boolean(servicio), codigo: codigo ? enmascarar(codigo) : "", baseUrl };
  }

  function emparejar(c) {
    const n = normalizarCodigo(c);
    if (n.length < 8) throw new Error("codigo_corto");
    codigo = n;
    try {
      storage?.set?.(codigo);
    } catch {
      /* persistencia best-effort */
    }
    crear();
    return estado();
  }

  function desemparejar() {
    codigo = "";
    servicio = null;
    try {
      storage?.clear?.();
    } catch {
      /* noop */
    }
    return estado();
  }

  async function sincronizar() {
    if (!servicio) throw new Error("no_emparejado");
    const lista = bookmarks.list({ limit: 2000 }) || [];
    const urlsActuales = new Set(lista.map((b) => b.url));
    let previas = new Set();
    try {
      previas = new Set(JSON.parse(storage?.getSnapshot?.() || "[]"));
    } catch {
      previas = new Set();
    }

    const locales = lista.map((b) => ({
      id: b.url,
      updatedAt: Date.parse(b.createdAt) || 0,
      tipo: "bookmarks",
      datos: { url: b.url, title: b.title, createdAt: b.createdAt },
    }));
    // Tombstones: URLs que estaban en el último sync y ya no están localmente.
    for (const u of previas) {
      if (!urlsActuales.has(u)) locales.push({ id: u, updatedAt: ahora(), tipo: "bookmarks", deleted: true });
    }
    // Historial (opt-in): set por URL (visita más reciente). Add-only.
    if (history && storage?.isHistoryEnabled?.() === true) {
      for (const h of history.list({ limit: 300 }) || []) {
        if (!h || typeof h.url !== "string") continue;
        locales.push({
          id: `hist:${h.url}`,
          updatedAt: Date.parse(h.visitedAt) || 0,
          tipo: "history",
          datos: { url: h.url, title: h.title, visitedAt: h.visitedAt },
        });
      }
    }

    const remotos = await servicio.sincronizar(locales);
    let agregados = 0;
    let borrados = 0;
    for (const it of remotos) {
      if (it.deleted === true) {
        if (bookmarks.has(it.id)) {
          bookmarks.remove(it.id);
          borrados += 1;
        }
        continue;
      }
      if (it.tipo === "history") {
        if (history && it.datos && typeof it.datos.url === "string") {
          history.add({ url: it.datos.url, title: it.datos.title, visitedAt: it.datos.visitedAt });
        }
        continue;
      }
      const d = it.datos;
      if (!d || typeof d.url !== "string") continue;
      if (!bookmarks.has(d.url)) {
        bookmarks.toggle({ url: d.url, title: d.title });
        agregados += 1;
      }
    }

    // Snapshot = URLs actuales tras aplicar remotos (base para detectar borrados).
    const finales = (bookmarks.list({ limit: 2000 }) || []).map((b) => b.url);
    try {
      storage?.setSnapshot?.(JSON.stringify(finales));
    } catch {
      /* snapshot best-effort */
    }

    return { total: remotos.length, agregados, borrados };
  }

  async function dispositivos() {
    if (!servicio) return [];
    try {
      return await servicio.dispositivos();
    } catch {
      return [];
    }
  }

  return { estado, emparejar, desemparejar, sincronizar, dispositivos, codigoActual: () => codigo };
}

module.exports = { crearSyncManager, SYNC_URL_DEFECTO };
