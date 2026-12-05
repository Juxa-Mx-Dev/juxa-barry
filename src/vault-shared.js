"use strict";

/**
 * Cliente de ítems COMPARTIDOS del vault (Barry) usando el envelope v1.
 * Cifra/descifra en el cliente (vault-crypto-v1) y transporta solo
 * ciphertext+nonce+metadata al servicio (zero-knowledge). Auth: Bearer + X-Team-Id.
 * La bóveda LOCAL (scrypt) es aparte.
 */
const { cifrarV1, descifrarV1 } = require("./vault-crypto-v1");

function crearVaultCompartido({ apiUrl, token, teamId, fetchImpl = fetch } = {}) {
  const base = String(apiUrl || "").replace(/\/$/, "");
  function cabeceras(extra = {}) {
    const h = { "content-type": "application/json", ...extra };
    if (token) h.authorization = `Bearer ${token}`;
    if (teamId) h["x-team-id"] = teamId;
    return h;
  }
  function exigir() {
    if (!base || !token || !teamId) throw new Error("VAULT_COMPARTIDO_NO_CONFIGURADO");
  }

  async function crear(master, item) {
    exigir();
    const env = cifrarV1(master, JSON.stringify(item));
    const res = await fetchImpl(`${base}/api/v1/items`, {
      method: "POST",
      headers: cabeceras(),
      body: JSON.stringify({
        ciphertext: env.ciphertext,
        nonce: env.nonce,
        type: item.type || "login",
        name: item.name || "",
        metadata: env.metadata,
      }),
    });
    if (!res.ok) throw new Error(`vault.crear ${res.status}`);
    return res.json();
  }

  async function leer(master, id) {
    exigir();
    const res = await fetchImpl(`${base}/api/v1/items/${encodeURIComponent(id)}`, { headers: cabeceras() });
    if (!res.ok) throw new Error(`vault.leer ${res.status}`);
    const data = await res.json();
    return JSON.parse(descifrarV1(master, { ciphertext: data.ciphertext, nonce: data.nonce, metadata: data.metadata }));
  }

  async function listar() {
    exigir();
    const res = await fetchImpl(`${base}/api/v1/items`, { headers: cabeceras() });
    if (!res.ok) throw new Error(`vault.listar ${res.status}`);
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items : [];
  }

  return { crear, leer, listar };
}

module.exports = { crearVaultCompartido };
