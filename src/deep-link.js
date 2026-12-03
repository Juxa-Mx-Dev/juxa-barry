"use strict";

/**
 * Router puro de deep links de Barry (`juxa://`).
 * No toca Electron: se prueba con `node --test`.
 *
 * Contrato:
 *   juxa://open?url=https%3A%2F%2Fjuxa.io   → abrir URL http(s)
 *   juxa://open/https%3A%2F%2Fjuxa.io       → abrir URL http(s)
 *   juxa://search?q=contrato                → buscar en JUXA Search
 */

function esHttpSegura(texto) {
  try {
    const url = new URL(String(texto));
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function destinoDeepLink(raw) {
  let url;
  try {
    url = new URL(String(raw || ""));
  } catch {
    return null;
  }
  if (url.protocol.toLowerCase() !== "juxa:") return null;

  const host = (url.hostname || "").toLowerCase();
  const segmento = host || (url.pathname.split("/").filter(Boolean)[0] || "").toLowerCase();
  if (segmento === "open") {
    const porRuta = url.pathname.replace(/^\/+/, "");
    const candidato = (url.searchParams.get("url") || (porRuta ? decodeURIComponent(porRuta) : "")).trim();
    if (!esHttpSegura(candidato)) return null;
    return { action: "open", url: candidato };
  }
  if (segmento === "search") {
    const porRuta = url.pathname.replace(/^\/+/, "");
    const consulta = (url.searchParams.get("q") || url.searchParams.get("query") || (porRuta ? decodeURIComponent(porRuta) : ""))
      .trim()
      .slice(0, 300);
    if (!consulta) return null;
    return { action: "search", query: consulta };
  }
  return null;
}

module.exports = { destinoDeepLink, esHttpSegura };
