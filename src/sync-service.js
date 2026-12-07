"use strict";

/**
 * Orquestador de sincronización cifrada (cliente). Reutiliza:
 *   - `sync-e2e`  → derivar clave del código de emparejamiento + cifrar/descifrar.
 *   - `sync-core` → empaquetar (zero-knowledge) + resolver LWW entre dispositivos.
 *
 * Flujo: emparejar con código → cifrar locales → POST /sync → GET /sync →
 * planSync (LWW) → descifrar estado final. Nunca envía claro ni la clave.
 * `fetchImpl`, `deviceId` y `ahora` son inyectables para probar sin red.
 */
const { derivarDeCodigo, cifrarItem, descifrarItem } = require("./sync-e2e");
const { planSync, empaquetarSync } = require("./sync-core");

function crearSyncService({ baseUrl, deviceId, fetchImpl = fetch, ahora = Date.now } = {}) {
  let sesion = null;

  function emparejar(codigo, opts) {
    const par = derivarDeCodigo(codigo, opts);
    sesion = { syncId: par.syncId, encKey: par.encKey };
    return { syncId: sesion.syncId };
  }
  function desemparejar() {
    sesion = null;
  }
  function estaEmparejado() {
    return sesion != null;
  }
  function cabeceras() {
    return { "content-type": "application/json", "x-sync-owner": sesion.syncId };
  }

  /**
   * Empuja los ítems locales y devuelve el estado fusionado descifrado.
   * @param {Array<{id:string, updatedAt:number, tipo?:string, datos:object}>} locales
   */
  async function sincronizar(locales) {
    if (!sesion) throw new Error("no_emparejado");
    const ahoraMs = ahora();
    const sobres = (locales || [])
      .map((it) => {
        if (!it || typeof it.id !== "string") return null;
        const borrado = it.deleted === true;
        const payload = borrado ? { deleted: true } : it.datos;
        if (!payload) return null;
        const sobre = cifrarItem(sesion.encKey, payload);
        const env = empaquetarSync({ id: it.id, updatedAt: Number(it.updatedAt) || ahoraMs, tipo: it.tipo, deviceId, ...sobre });
        return env ? { ...env, deleted: borrado } : null;
      })
      .filter(Boolean);

    // Push por lotes (el backend limita 500 ítems por request).
    for (let i = 0; i < sobres.length; i += 500) {
      const lote = sobres.slice(i, i + 500);
      await fetchImpl(`${baseUrl}/sync`, {
        method: "POST",
        headers: cabeceras(),
        body: JSON.stringify({ deviceId, items: lote }),
      });
    }

    const res = await fetchImpl(`${baseUrl}/sync`, { headers: cabeceras() });
    const remoto = res && res.ok ? (await res.json()).items || [] : [];

    const plan = planSync(sobres, remoto);
    const estado = [];
    for (const envoltura of plan) {
      if (envoltura.deleted === true) {
        estado.push({ id: envoltura.id, updatedAt: envoltura.updatedAt, deleted: true, tipo: envoltura.tipo, datos: null });
        continue;
      }
      try {
        estado.push({ id: envoltura.id, updatedAt: envoltura.updatedAt, deleted: false, tipo: envoltura.tipo, datos: descifrarItem(sesion.encKey, envoltura) });
      } catch {
        /* sobre de otra clave (no debería por el aislamiento): se ignora */
      }
    }
    return estado;
  }

  /** Lista los dispositivos vinculados (que han hecho push) en este buzón. */
  async function dispositivos() {
    if (!sesion) return [];
    const res = await fetchImpl(`${baseUrl}/sync/devices`, { headers: cabeceras() });
    return res && res.ok ? (await res.json()).devices || [] : [];
  }

  return { emparejar, desemparejar, estaEmparejado, sincronizar, dispositivos };
}

module.exports = { crearSyncService };
