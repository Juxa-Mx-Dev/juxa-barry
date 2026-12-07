"use strict";

/**
 * Cifrado extremo-a-extremo para el sync (patrón WhatsApp/Telegram), complementa
 * a `sync-core` (que empaqueta y resuelve LWW). Aquí está lo que faltaba: cifrar.
 *
 * - De un CÓDIGO de emparejamiento se derivan tres cosas con scrypt:
 *     · `syncId`  → "buzón" público (x-sync-owner) para aislar a cada usuario.
 *     · `encKey`  → clave AES-256-GCM que NUNCA sale del dispositivo.
 *     · `idKey`   → clave HMAC para opacar los ids lógicos (la URL no viaja).
 *   Dos dispositivos con el mismo código derivan el mismo par y se "ven".
 * - Ítem de sync: `nonce` (IV) + `ciphertext` = datos||tag (AEAD). El servidor no
 *   puede descifrar ni conoce la clave.
 *
 * Puro (Node crypto), sin red ni disco: se prueba sin UI.
 */
const crypto = require("node:crypto");
const { cifrarConClave, descifrarConClave } = require("./vault-crypto");

const TAG_BYTES = 16;
const AAD = "barry-sync|v1";
const KDF_DEFECTO = Object.freeze({ N: 16384, r: 8, p: 1, keylen: 32 });

function normalizarCodigo(codigo) {
  return String(codigo ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Deriva `{ syncId, encKey, idKey }` de un código legible (≥8 alfanuméricos). */
function derivarDeCodigo(codigo, opts = {}) {
  const c = normalizarCodigo(codigo);
  if (c.length < 8) throw new Error("codigo_corto");
  const N = Number(opts.N ?? KDF_DEFECTO.N);
  const kdf = (info, len) => crypto.scryptSync(`${info}|${c}`, `barry-sync|${info}|v1`, len, { N, r: KDF_DEFECTO.r, p: KDF_DEFECTO.p });
  const syncId = kdf("id", 16).toString("hex"); // 32 hex → válido como x-sync-owner
  const encKey = kdf("enc", KDF_DEFECTO.keylen);
  const idKey = kdf("idx", KDF_DEFECTO.keylen);
  return { syncId, encKey, idKey };
}

/**
 * Id de cable (opaco) para un id lógico: `v2_` + HMAC-SHA256(idKey, idLocal)
 * en base64url. El servidor nunca ve el id lógico (p. ej. la URL).
 */
function idCable(idKey, idLocal) {
  const h = crypto.createHmac("sha256", idKey).update(String(idLocal ?? "")).digest();
  return `v2_${h.toString("base64url")}`;
}

/** Cifra un objeto → `{ nonce, ciphertext }` listo para POST /sync. */
function cifrarItem(encKey, obj) {
  const sobre = cifrarConClave(encKey, JSON.stringify(obj), AAD);
  const tag = Buffer.from(sobre.tag, "base64");
  const datos = Buffer.from(sobre.datos, "base64");
  return { nonce: sobre.iv, ciphertext: Buffer.concat([datos, tag]).toString("base64") };
}

/** Descifra un ítem de sync → objeto. Lanza si la clave/AAD no cuadran. */
function descifrarItem(encKey, item) {
  const buf = Buffer.from(String(item?.ciphertext || ""), "base64");
  if (buf.length <= TAG_BYTES) throw new Error("sobre_invalido");
  const datos = buf.subarray(0, buf.length - TAG_BYTES);
  const tag = buf.subarray(buf.length - TAG_BYTES);
  return JSON.parse(descifrarConClave(encKey, { iv: item.nonce, tag: tag.toString("base64"), datos: datos.toString("base64") }, AAD));
}

module.exports = { normalizarCodigo, derivarDeCodigo, idCable, cifrarItem, descifrarItem };
