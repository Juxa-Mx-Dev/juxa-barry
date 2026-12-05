"use strict";

/**
 * Envelope cripto canónico Vault v1 (interoperable con web/extensión/Barry).
 * PBKDF2-SHA256 (310000) + AES-256-GCM (IV 12) + base64(ct||tag).
 * El salt/KDF viaja en metadata.kdf; la llave se deriva de ahí (no de salt fijo).
 * Zero-knowledge: el servidor solo ve ciphertext+nonce+metadata.
 *
 * Nota: la bóveda LOCAL puede seguir con scrypt; los ítems COMPARTIDOS usan v1.
 */
const crypto = require("node:crypto");

const ITER = 310000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function derivarLlaveV1(master, kdf) {
  if (!kdf || kdf.algo !== "PBKDF2-SHA256" || !Number.isFinite(kdf.iter) || typeof kdf.salt !== "string") {
    throw new Error("kdf_invalido");
  }
  return crypto.pbkdf2Sync(String(master), Buffer.from(kdf.salt, "base64"), kdf.iter, 32, "sha256");
}

function cifrarV1(master, plaintext, { salt } = {}) {
  const saltB = salt ? Buffer.from(salt, "base64") : crypto.randomBytes(SALT_BYTES);
  const metadata = { v: 1, kdf: { algo: "PBKDF2-SHA256", iter: ITER, salt: saltB.toString("base64") } };
  const llave = derivarLlaveV1(master, metadata.kdf);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", llave, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: Buffer.concat([ct, tag]).toString("base64"),
    nonce: iv.toString("base64"),
    metadata,
  };
}

function descifrarV1(master, { ciphertext, nonce, metadata } = {}) {
  if (typeof ciphertext !== "string" || typeof nonce !== "string" || !metadata?.kdf) {
    throw new Error("item_invalido");
  }
  const llave = derivarLlaveV1(master, metadata.kdf);
  const datos = Buffer.from(ciphertext, "base64");
  if (datos.length <= TAG_BYTES) throw new Error("item_invalido");
  const ct = datos.subarray(0, datos.length - TAG_BYTES);
  const tag = datos.subarray(datos.length - TAG_BYTES);
  const decipher = crypto.createDecipheriv("aes-256-gcm", llave, Buffer.from(nonce, "base64"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

module.exports = { ITER, cifrarV1, descifrarV1 };
