"use strict";

/**
 * Cliente de sync (app). Empuja/trae ítems cifrados (zero-knowledge) y fusiona
 * con last-write-wins usando sync-core. Sin red real en tests (fetch inyectable).
 * El backend (/api/v1/sync) y la DPIA son infra/HITL.
 */
const { empaquetarSync, planSync } = require("./sync-core");

function crearSyncCliente({ apiUrl, deviceId, fetchImpl = fetch } = {}) {
  const base = String(apiUrl || "").replace(/\/$/, "");
  const cabeceras = () => ({ "content-type": "application/json" });

  async function pull() {
    if (!base) throw new Error("SYNC_NO_CONFIGURADO");
    const res = await fetchImpl(`${base}/api/v1/sync?device=${encodeURIComponent(deviceId || "")}`, { headers: cabeceras() });
    if (!res.ok) throw new Error(`SYNC_PULL ${res.status}`);
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.items) ? data.items : [];
  }

  async function push(items) {
    if (!base) throw new Error("SYNC_NO_CONFIGURADO");
    const payload = (Array.isArray(items) ? items : []).map(empaquetarSync).filter(Boolean);
    const res = await fetchImpl(`${base}/api/v1/sync`, {
      method: "POST",
      headers: cabeceras(),
      body: JSON.stringify({ deviceId: deviceId || "", items: payload }),
    });
    if (!res.ok) throw new Error(`SYNC_PUSH ${res.status}`);
    return res.json().catch(() => ({}));
  }

  async function sincronizar(locales) {
    const remotos = await pull();
    const plan = planSync(locales, remotos);
    await push(plan);
    return plan;
  }

  return { pull, push, sincronizar };
}

module.exports = { crearSyncCliente };
