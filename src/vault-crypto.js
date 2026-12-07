"use strict";

/**
 * Primitivas de la bóveda local de Barry.
 *
 * - Derivación de clave: scrypt (Node) con parámetros serializables.
 * - Cifrado: AES-256-GCM con IV aleatorio de 12 bytes y tag de 16 bytes.
 * - AAD: la cabecera (versión + KDF) se autentica junto con el contenido.
 *
 * Este módulo no toca disco ni Electron: solo criptografía determinista y
 * helpers puros para poder probar la bóveda sin UI.
 */
const crypto = require("node:crypto");

const KDF_DEFECTO = Object.freeze({
  algoritmo: "scrypt",
  N: 65536,
  r: 8,
  p: 1,
  keylen: 32,
});

const LIMITES = Object.freeze({
  N_MIN: 1024,
  N_MAX: 1 << 17,
  R_MIN: 1,
  R_MAX: 16,
  P_MIN: 1,
  P_MAX: 8,
  SAL_MIN: 16,
  SAL_MAX: 64,
  IV_BYTES: 12,
  TAG_BYTES: 16,
  CLAVE_BYTES: 32,
});

function esEntero(valor) {
  return Number.isInteger(valor);
}

/**
 * Valida y normaliza una cabecera KDF. Si `sal` falta y `generarSal` es true,
 * se crea una sal nueva. En lectura de archivos se exige sal existente.
 */
function normalizarKdf(entrada = {}, { generarSiFalta = false } = {}) {
  const crudo = entrada && typeof entrada === "object" ? entrada : {};
  const N = Number(crudo.N ?? KDF_DEFECTO.N);
  const r = Number(crudo.r ?? KDF_DEFECTO.r);
  const p = Number(crudo.p ?? KDF_DEFECTO.p);
  const keylen = Number(crudo.keylen ?? KDF_DEFECTO.keylen);
  if (!esEntero(N) || N < LIMITES.N_MIN || N > LIMITES.N_MAX || (N & (N - 1)) !== 0) {
    throw new Error("kdf_invalido");
  }
  if (!esEntero(r) || r < LIMITES.R_MIN || r > LIMITES.R_MAX) throw new Error("kdf_invalido");
  if (!esEntero(p) || p < LIMITES.P_MIN || p > LIMITES.P_MAX) throw new Error("kdf_invalido");
  if (keylen !== LIMITES.CLAVE_BYTES) throw new Error("kdf_invalido");
  let sal = crudo.sal;
  if (!sal && generarSiFalta) sal = crypto.randomBytes(LIMITES.SAL_MIN).toString("base64");
  if (typeof sal !== "string" || !sal) throw new Error("kdf_invalido");
  const bytes = Buffer.from(sal, "base64");
  if (bytes.length < LIMITES.SAL_MIN || bytes.length > LIMITES.SAL_MAX) {
    throw new Error("kdf_invalido");
  }
  return { algoritmo: "scrypt", N, r, p, keylen, sal };
}

function kdfNuevo(overrides = {}) {
  return normalizarKdf({ ...KDF_DEFECTO, ...overrides }, { generarSiFalta: true });
}

/** Memoria aproximada de scrypt: 128 * N * r. Se deja margen para maxmem. */
function maxmemScrypt(kdf) {
  return Math.max(64 * 1024 * 1024, 128 * kdf.N * kdf.r * 2);
}

function derivarClave(password, kdf) {
  const secreto = String(password ?? "");
  if (!secreto) throw new Error("password_requerida");
  const normal = normalizarKdf(kdf);
  const sal = Buffer.from(normal.sal, "base64");
  return crypto.scryptSync(secreto, sal, normal.keylen, {
    N: normal.N,
    r: normal.r,
    p: normal.p,
    maxmem: maxmemScrypt(normal),
  });
}

function cifrarConClave(clave, textoPlano, aad = "") {
  if (!Buffer.isBuffer(clave) || clave.length !== LIMITES.CLAVE_BYTES) {
    throw new Error("clave_invalida");
  }
  const iv = crypto.randomBytes(LIMITES.IV_BYTES);
  const cifrador = crypto.createCipheriv("aes-256-gcm", clave, iv);
  if (aad) cifrador.setAAD(Buffer.from(String(aad), "utf8"));
  const plano = Buffer.isBuffer(textoPlano) ? textoPlano : Buffer.from(String(textoPlano ?? ""), "utf8");
  const datos = Buffer.concat([cifrador.update(plano), cifrador.final()]);
  return {
    iv: iv.toString("base64"),
    tag: cifrador.getAuthTag().toString("base64"),
    datos: datos.toString("base64"),
  };
}

function descifrarConClave(clave, sobre, aad = "") {
  if (!Buffer.isBuffer(clave) || clave.length !== LIMITES.CLAVE_BYTES) {
    throw new Error("clave_invalida");
  }
  if (!sobre || typeof sobre !== "object") throw new Error("sobre_invalido");
  let iv;
  let tag;
  let datos;
  try {
    iv = Buffer.from(String(sobre.iv || ""), "base64");
    tag = Buffer.from(String(sobre.tag || ""), "base64");
    datos = Buffer.from(String(sobre.datos || ""), "base64");
  } catch {
    throw new Error("sobre_invalido");
  }
  if (iv.length !== LIMITES.IV_BYTES || tag.length !== LIMITES.TAG_BYTES) {
    throw new Error("sobre_invalido");
  }
  const descifrador = crypto.createDecipheriv("aes-256-gcm", clave, iv);
  if (aad) descifrador.setAAD(Buffer.from(String(aad), "utf8"));
  descifrador.setAuthTag(tag);
  try {
    const plano = Buffer.concat([descifrador.update(datos), descifrador.final()]);
    return plano.toString("utf8");
  } catch {
    throw new Error("descifrado_fallido");
  }
}

/** AAD canónica de la bóveda: cualquier cambio de KDF invalida el GCM. */
function aadBoveda(kdf) {
  const n = normalizarKdf(kdf);
  return `barry-vault|2|${n.algoritmo}|${n.N}|${n.r}|${n.p}|${n.sal}|${n.keylen}|aes-256-gcm`;
}

/** AAD canónica de una exportación cifrada. */
function aadExportacion(kdf) {
  const n = normalizarKdf(kdf);
  return `barry-vault-export|1|${n.algoritmo}|${n.N}|${n.r}|${n.p}|${n.sal}|${n.keylen}|aes-256-gcm`;
}

module.exports = {
  KDF_DEFECTO,
  LIMITES,
  normalizarKdf,
  kdfNuevo,
  derivarClave,
  cifrarConClave,
  descifrarConClave,
  aadBoveda,
  aadExportacion,
  maxmemScrypt,
};
