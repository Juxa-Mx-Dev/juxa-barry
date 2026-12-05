"use strict";

/**
 * Passkeys core (puro). Política de uso de WebAuthn y metadata de credencial
 * (NUNCA la clave privada). El almacenamiento real lo hace el SO/keychain.
 */

function puedeUsarPasskeys(entorno) {
  if (!entorno || typeof entorno !== "object") return false;
  if (entorno.seguro !== true) return false; // contexto seguro (https/localhost)
  if (entorno.privada === true) return false; // no en incógnito
  if (entorno.soportado === false) return false;
  return true;
}

function metadataPasskey(info) {
  if (!info || typeof info.id !== "string" || !info.id) return null;
  return {
    id: info.id,
    rpId: String(info.rpId || ""),
    userName: String(info.userName || ""),
    createdAt: Number.isFinite(info.createdAt) ? info.createdAt : 0,
  };
}

module.exports = { puedeUsarPasskeys, metadataPasskey };
