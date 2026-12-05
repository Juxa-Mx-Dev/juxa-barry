"use strict";

/**
 * Sync core (puro, sin red ni disco). Define qué se sincroniza, resuelve
 * conflictos por last-write-wins (con desempate determinista por deviceId) y
 * empaqueta los ítems en metadata ZERO-KNOWLEDGE (solo ciphertext+nonce+versión;
 * el servidor nunca ve plaintext). El backend real y la DPIA son HITL/infra.
 */

const TIPOS_SYNC = Object.freeze(["bookmarks", "history", "passwords", "sessions"]);

function esVersionable(item) {
  return Boolean(item) && typeof item === "object" && typeof item.id === "string" && Number.isFinite(item.updatedAt);
}

function resolverConflicto(local, remoto) {
  if (!esVersionable(local)) return remoto || null;
  if (!esVersionable(remoto)) return local;
  if (local.updatedAt > remoto.updatedAt) return local;
  if (remoto.updatedAt > local.updatedAt) return remoto;
  // Empate: el de mayor deviceId gana (determinista entre dispositivos).
  return String(local.deviceId || "") >= String(remoto.deviceId || "") ? local : remoto;
}

function empaquetarSync(item) {
  if (!item || typeof item !== "object") return null;
  if (typeof item.id !== "string" || typeof item.ciphertext !== "string" || typeof item.nonce !== "string") return null;
  return {
    id: item.id,
    tipo: TIPOS_SYNC.includes(item.tipo) ? item.tipo : "bookmarks",
    ciphertext: item.ciphertext,
    nonce: item.nonce,
    version: Number.isFinite(item.version) ? item.version : 1,
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
    deviceId: typeof item.deviceId === "string" ? item.deviceId : "",
  };
}

function planSync(localItems, remotoItems) {
  const porId = new Map();
  for (const it of Array.isArray(localItems) ? localItems : []) {
    if (esVersionable(it)) porId.set(it.id, it);
  }
  for (const it of Array.isArray(remotoItems) ? remotoItems : []) {
    if (!esVersionable(it)) continue;
    porId.set(it.id, resolverConflicto(porId.get(it.id), it));
  }
  return [...porId.values()];
}

module.exports = { TIPOS_SYNC, esVersionable, resolverConflicto, empaquetarSync, planSync };
