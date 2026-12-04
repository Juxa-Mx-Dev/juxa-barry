"use strict";

/**
 * Anti-fingerprinting (core puro). Decide qué vectores neutralizar y filtra
 * cabeceras que delatan navegador/plataforma. El wiring Electron (webRequest,
 * session) vive en main.js; esto es la lógica testeable.
 */

const VECTORES = [
  "userAgent", "headers", "canvas", "webgl", "audio",
  "fonts", "timezone", "screen", "plugins", "languages",
];

const CABECERAS_FINGERPRINT = [
  "sec-ch-ua",
  "sec-ch-ua-platform",
  "sec-ch-ua-mobile",
  "sec-ch-ua-platform-version",
];

function medidasAntiFingerprint(opciones = {}) {
  const nivel = opciones.nivel === "estricto" ? "estricto" : "basico";
  const activas = [];
  if (opciones.userAgent !== false) activas.push("userAgent");
  if (opciones.headers !== false) activas.push("headers");
  if (nivel === "estricto") activas.push("canvas", "webgl", "audio", "fonts");
  return activas;
}

function cabecerasFiltradas(headers, bloqueadas = CABECERAS_FINGERPRINT) {
  const set = new Set((bloqueadas || []).map((h) => String(h).toLowerCase()));
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (!set.has(String(k).toLowerCase())) out[k] = v;
  }
  return out;
}

module.exports = { VECTORES, CABECERAS_FINGERPRINT, medidasAntiFingerprint, cabecerasFiltradas };
