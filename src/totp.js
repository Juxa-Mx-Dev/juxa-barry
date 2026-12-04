"use strict";

/**
 * TOTP RFC 6238 / otpauth:// (clean-room, solo Node crypto).
 *
 * Soporta SHA-1/SHA-256/SHA-512, 6-8 dígitos y periodo configurable.
 * No persiste secretos: la bóveda los guarda cifrados.
 */
const crypto = require("node:crypto");

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ALGORITMOS = Object.freeze({ SHA1: "sha1", SHA256: "sha256", SHA512: "sha512" });

function normalizarAlgoritmo(valor) {
  const texto = String(valor || "SHA1").toUpperCase().replace(/[-_]/g, "");
  if (!Object.prototype.hasOwnProperty.call(ALGORITMOS, texto)) throw new Error("algoritmo_invalido");
  return texto;
}

function base32Decodificar(texto) {
  const limpio = String(texto ?? "")
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/=+$/g, "");
  if (!limpio) throw new Error("secreto_vacio");
  let bits = 0;
  let acumulado = 0;
  const salida = [];
  for (const caracter of limpio) {
    const indice = BASE32.indexOf(caracter);
    if (indice < 0) throw new Error("base32_invalido");
    acumulado = (acumulado << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      salida.push((acumulado >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(salida);
}

function base32Codificar(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!bytes.length) return "";
  let bits = 0;
  let valor = 0;
  let salida = "";
  for (const byte of bytes) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += BASE32[(valor >>> (bits - 5)) & 0x1f];
      bits -= 5;
    }
  }
  if (bits > 0) salida += BASE32[(valor << (5 - bits)) & 0x1f];
  return salida;
}

function normalizarSecreto(secreto) {
  return base32Codificar(base32Decodificar(secreto));
}

function enteroEnRango(valor, defecto, minimo, maximo) {
  const numero = valor === undefined || valor === null || valor === "" ? defecto : Number(valor);
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) throw new Error("parametro_invalido");
  return numero;
}

function parsearOtpauth(uri) {
  let url;
  try {
    url = new URL(String(uri || ""));
  } catch {
    throw new Error("otpauth_invalido");
  }
  if (url.protocol !== "otpauth:") throw new Error("otpauth_invalido");
  const tipo = url.host.toLowerCase();
  if (tipo === "hotp") throw new Error("hotp_no_soportado");
  if (tipo !== "totp") throw new Error("otpauth_invalido");

  const secretoCrudo = url.searchParams.get("secret");
  if (!secretoCrudo) throw new Error("secreto_requerido");
  const secreto = normalizarSecreto(secretoCrudo);

  let etiqueta = "";
  try {
    etiqueta = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("etiqueta_invalida");
  }
  const separador = etiqueta.indexOf(":");
  const emisorEtiqueta = separador >= 0 ? etiqueta.slice(0, separador) : "";
  const cuenta = separador >= 0 ? etiqueta.slice(separador + 1) : etiqueta;
  const emisorParametro = String(url.searchParams.get("issuer") || "").trim();
  const emisor = emisorParametro || emisorEtiqueta.trim();
  const algoritmo = normalizarAlgoritmo(url.searchParams.get("algorithm") || "SHA1");
  const digitos = enteroEnRango(url.searchParams.get("digits"), 6, 6, 8);
  const periodo = enteroEnRango(url.searchParams.get("period"), 30, 1, 300);

  return {
    tipo: "totp",
    secreto,
    etiqueta,
    emisor,
    cuenta,
    algoritmo,
    digitos,
    periodo,
  };
}

function crearOtpauth({
  secreto,
  emisor = "",
  cuenta = "",
  etiqueta = "",
  algoritmo = "SHA1",
  digitos = 6,
  periodo = 30,
} = {}) {
  const secretoNormal = normalizarSecreto(secreto);
  const alg = normalizarAlgoritmo(algoritmo);
  const dig = enteroEnRango(digitos, 6, 6, 8);
  const per = enteroEnRango(periodo, 30, 1, 300);
  const emisorLimpio = String(emisor || "").trim();
  const cuentaLimpia = String(cuenta || "").trim();
  const etiquetaLimpia = String(etiqueta || "").trim();
  const labelBase = etiquetaLimpia || [emisorLimpio, cuentaLimpia].filter(Boolean).join(":");
  if (!labelBase) throw new Error("etiqueta_requerida");
  const label = labelBase
    .split(":")
    .map((parte) => encodeURIComponent(parte))
    .join(":");
  const params = new URLSearchParams({
    secret: secretoNormal,
    algorithm: alg,
    digits: String(dig),
    period: String(per),
  });
  if (emisorLimpio) params.set("issuer", emisorLimpio);
  return `otpauth://totp/${label}?${params.toString()}`;
}

function contadorDesdeTimestamp(timestamp) {
  return Math.floor(Number(timestamp) / 1000);
}

function generarTOTP(secreto, {
  timestamp = Date.now(),
  digitos = 6,
  periodo = 30,
  algoritmo = "SHA1",
} = {}) {
  const llave = base32Decodificar(secreto);
  if (!llave.length) throw new Error("secreto_vacio");
  const dig = enteroEnRango(digitos, 6, 6, 8);
  const per = enteroEnRango(periodo, 30, 1, 300);
  const alg = ALGORITMOS[normalizarAlgoritmo(algoritmo)];
  const contador = Math.floor(contadorDesdeTimestamp(timestamp) / per);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(contador));
  const hmac = crypto.createHmac(alg, llave).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binario =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binario % 10 ** dig).padStart(dig, "0");
}

function compararConstante(a, b) {
  const izquierda = Buffer.from(String(a), "utf8");
  const derecha = Buffer.from(String(b), "utf8");
  if (izquierda.length !== derecha.length) return false;
  return crypto.timingSafeEqual(izquierda, derecha);
}

function verificarTOTP(secreto, codigo, {
  timestamp = Date.now(),
  digitos = 6,
  periodo = 30,
  algoritmo = "SHA1",
  ventana = 1,
} = {}) {
  const limpio = String(codigo ?? "").replace(/\s+/g, "");
  const dig = enteroEnRango(digitos, 6, 6, 8);
  if (!/^\d+$/.test(limpio) || limpio.length !== dig) return false;
  const per = enteroEnRango(periodo, 30, 1, 300);
  const margen = enteroEnRango(ventana, 1, 0, 10);
  const base = Math.floor(contadorDesdeTimestamp(timestamp) / per);
  for (let delta = -margen; delta <= margen; delta += 1) {
    const esperado = generarTOTP(secreto, {
      timestamp: (base + delta) * per * 1000,
      digitos: dig,
      periodo: per,
      algoritmo,
    });
    if (compararConstante(esperado, limpio)) return true;
  }
  return false;
}

function segundosRestantes(periodo = 30, timestamp = Date.now()) {
  const per = enteroEnRango(periodo, 30, 1, 300);
  const segundos = Math.floor(Number(timestamp) / 1000);
  return per - (segundos % per);
}

module.exports = {
  base32Decodificar,
  base32Codificar,
  normalizarSecreto,
  parsearOtpauth,
  crearOtpauth,
  generarTOTP,
  verificarTOTP,
  segundosRestantes,
  normalizarAlgoritmo,
  ALGORITMOS,
};
