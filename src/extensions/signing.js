"use strict";

/**
 * Contrato de firma de paquetes del catálogo JUXA (v1).
 * Ed25519 sobre un payload canónico que enlaza id, versión, hash del ZIP,
 * tamaño y rango de runtime. Ver docs/EXTENSIONS-PUBLICACION.md.
 */

const crypto = require("node:crypto");

const ALG = "ed25519";
const PREFIJO = "juxy-ext/1";
const PATRON_SHA256 = /^[0-9a-f]{64}$/;
const PATRON_KEY_ID = /^[a-z0-9][a-z0-9._-]{2,63}$/;

function payloadCanonico({ id, version, sha256, size, runtimeMin, runtimeMax }) {
  const linea = (v) => String(v ?? "");
  for (const [k, v] of Object.entries({ id, version, sha256, runtimeMin, runtimeMax })) {
    if (/[\r\n]/.test(linea(v))) throw new Error(`campo_invalido:${k}`);
  }
  return Buffer.from(
    [PREFIJO, `id=${linea(id)}`, `version=${linea(version)}`, `sha256=${linea(sha256)}`, `size=${Number(size)}`, `runtimeMin=${linea(runtimeMin)}`, `runtimeMax=${linea(runtimeMax)}`].join("\n"),
    "utf8",
  );
}

function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function firmar(datos, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("clave_no_ed25519");
  return crypto.sign(null, payloadCanonico(datos), key).toString("base64");
}

/** Devuelve true solo si la firma valida con la clave pública dada. Nunca lanza. */
function verificarFirma(datos, firmaBase64, publicKeyPem) {
  try {
    if (typeof firmaBase64 !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(firmaBase64)) return false;
    const key = crypto.createPublicKey(publicKeyPem);
    if (key.asymmetricKeyType !== "ed25519") return false;
    return crypto.verify(null, payloadCanonico(datos), key, Buffer.from(firmaBase64, "base64"));
  } catch {
    return false;
  }
}

function generarParDeClaves() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
}

module.exports = { ALG, PATRON_SHA256, PATRON_KEY_ID, payloadCanonico, sha256Hex, firmar, verificarFirma, generarParDeClaves };
