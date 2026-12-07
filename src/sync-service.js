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
const { derivarDeCodigo, idCable, cifrarItem, descifrarItem } = require("./sync-e2e");
const { planSync, empaquetarSync, resolverConflicto } = require("./sync-core");

function crearSyncService({ baseUrl, deviceId, fetchImpl = fetch, ahora = Date.now } = {}) {
  let sesion = null;

  function emparejar(codigo, opts) {
    const par = derivarDeCodigo(codigo, opts);
    sesion = { syncId: par.syncId, encKey: par.encKey, idKey: par.idKey };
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
   * El id lógico viaja cifrado dentro del payload; en el cable solo va un id
   * opaco (`v2_` + HMAC). Para compatibilidad, los ítems legacy (id en claro)
   * se siguen leyendo y se resuelven contra el mismo id lógico por LWW.
   * @param {Array<{id:string, updatedAt:number, tipo?:string, datos:object}>} locales
   */
  async function sincronizar(locales) {
    if (!sesion) throw new Error("no_emparejado");
    const ahoraMs = ahora();
    const sobres = (locales || [])
      .map((it) => {
        if (!it || typeof it.id !== "string") return null;
        const borrado = it.deleted === true;
        if (!borrado && !it.datos) return null;
        const idOpaco = idCable(sesion.idKey, it.id);
        const payload = borrado ? { id: it.id, deleted: true } : { ...it.datos, id: it.id };
        const sobre = cifrarItem(sesion.encKey, payload);
        const env = empaquetarSync({ id: idOpaco, updatedAt: Number(it.updatedAt) || ahoraMs, tipo: it.tipo, deviceId, ...sobre });
        // `empaquetarSync` no copia `deleted`; el servidor lo necesita como tombstone.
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
    const porIdLogico = new Map();
    for (const envoltura of plan) {
      const candidato = interpretar(envoltura);
      if (!candidato) continue;
      const previo = porIdLogico.get(candidato.id);
      if (!previo || resolverConflicto(previo, candidato) === candidato) {
        porIdLogico.set(candidato.id, candidato);
      }
    }
    return [...porIdLogico.values()].map((c) => ({
      id: c.id,
      updatedAt: c.updatedAt,
      deleted: c.deleted,
      tipo: c.tipo,
      datos: c.deleted ? null : c.datos,
    }));
  }

  /**
   * Interpreta una envoltura del plan: descifra el payload y recupera el id
   * lógico. Los ítems v2_ llevan el id dentro del payload; los legacy usan su
   * id de cable (en claro) como id lógico. Devuelve el mismo formato que el
   * manager espera hoy (id lógico + datos).
   */
  function interpretar(envoltura) {
    if (!envoltura || typeof envoltura.id !== "string") return null;
    const opaco = envoltura.id;
    const esV2 = opaco.startsWith("v2_");
    try {
      const payload = descifrarItem(sesion.encKey, envoltura);
      if (esV2) {
        const idLogico = typeof payload.id === "string" ? payload.id : "";
        if (!idLogico) return null;
        const { id, deleted, ...resto } = payload;
        return {
          id: idLogico,
          updatedAt: envoltura.updatedAt,
          deviceId: envoltura.deviceId || "",
          deleted: deleted === true,
          tipo: envoltura.tipo,
          datos: deleted === true ? null : resto,
        };
      }
      // Legacy: id en claro, payload sin id embebido (borrado = {deleted:true}).
      const deleted = payload.deleted === true;
      return {
        id: opaco,
        updatedAt: envoltura.updatedAt,
        deviceId: envoltura.deviceId || "",
        deleted,
        tipo: envoltura.tipo,
        datos: deleted ? null : payload,
      };
    } catch {
      /* sobre de otra clave (no debería por el aislamiento): se ignora */
      return null;
    }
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
