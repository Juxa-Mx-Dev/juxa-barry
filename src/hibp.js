"use strict";

/**
 * Verificación de contraseñas filtradas contra Have I Been Pwned usando
 * k-anonymity: solo se envía el prefijo SHA-1 de 5 caracteres. Nunca se envía
 * la contraseña, el hash completo ni el sufijo. Sin API key.
 *
 * Fuente del protocolo: https://haveibeenpwned.com/API/v3#SearchingPwnedPasswordsByRange
 */
const crypto = require("node:crypto");

const RANGO_URL = "https://api.pwnedpasswords.com/range/";
const USER_AGENT = "Barry-by-JUXA/0.1 (k-anonymity password check)";

function sha1Hex(password) {
  return crypto.createHash("sha1").update(String(password ?? ""), "utf8").digest("hex").toUpperCase();
}

function prefijoSHA1(password) {
  return sha1Hex(password).slice(0, 5);
}

function sufijoSHA1(password) {
  return sha1Hex(password).slice(5);
}

/**
 * Parsea la respuesta de /range/{prefijo}. Devuelve el conteo del sufijo
 * solicitado (0 si no aparece). Tolera CRLF y el padding de Add-Padding.
 */
function parsearRango(texto, sufijo) {
  const buscado = String(sufijo || "").toUpperCase();
  if (!buscado) return 0;
  for (const linea of String(texto || "").split(/\r?\n/)) {
    const separador = linea.indexOf(":");
    if (separador < 0) continue;
    const candidato = linea.slice(0, separador).trim().toUpperCase();
    if (candidato !== buscado) continue;
    const conteo = Number.parseInt(linea.slice(separador + 1).trim(), 10);
    return Number.isFinite(conteo) && conteo > 0 ? conteo : 0;
  }
  return 0;
}

async function consultarHIBP(password, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
} = {}) {
  const secreto = String(password ?? "");
  if (!secreto) return { ok: false, error: "password_vacia" };
  if (typeof fetchImpl !== "function") return { ok: false, error: "sin_fetch" };

  const prefijo = prefijoSHA1(secreto);
  const sufijo = sufijoSHA1(secreto);
  const controlador = typeof AbortController === "function" ? new AbortController() : null;
  const temporizador = controlador
    ? setTimeout(() => controlador.abort(), Math.max(1000, Number(timeoutMs) || 5000))
    : null;
  try {
    const respuesta = await fetchImpl(`${RANGO_URL}${prefijo}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
        Accept: "text/plain",
        "User-Agent": USER_AGENT,
      },
      ...(controlador ? { signal: controlador.signal } : {}),
    });
    if (!respuesta || !respuesta.ok) {
      return { ok: false, error: `http_${respuesta?.status || "desconocido"}` };
    }
    const texto = await respuesta.text();
    const conteo = parsearRango(texto, sufijo);
    return { ok: true, comprometida: conteo > 0, conteo };
  } catch (error) {
    if (error?.name === "AbortError" || error?.code === "ABORT_ERR") {
      return { ok: false, error: "timeout" };
    }
    return { ok: false, error: "red" };
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

module.exports = {
  RANGO_URL,
  sha1Hex,
  prefijoSHA1,
  sufijoSHA1,
  parsearRango,
  consultarHIBP,
};
