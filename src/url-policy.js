"use strict";
/**
 * Política de URL para equipos enterprise (embebido JUXA/JXMail).
 * Allowlist y blocklist por host; wildcard *.dominio. Fail-closed si la política
 * no se puede leer? No: sin política = navegación libre (BYOD). Con allowlist no
 * vacía, todo lo que no esté permitido se bloquea. Nunca abre loopback/metadata.
 */
const HOSTS_PROHIBIDOS = new Set([
  "localhost", "127.0.0.1", "0.0.0.0", "::1",
  "169.254.169.254", "metadata.google.internal",
]);

function normalizarPatron(patron) {
  const p = String(patron || "").trim().toLowerCase();
  if (!p) return "";
  try {
    if (p.includes("://")) return new URL(p).hostname.replace(/^www\./, "");
  } catch { return ""; }
  return p.replace(/^www\./, "").replace(/^\.+/, "");
}

function coincideHost(host, patron) {
  const h = String(host || "").toLowerCase().replace(/^www\./, "");
  const p = normalizarPatron(patron);
  if (!h || !p) return false;
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p || h.endsWith(`.${p}`);
}

function cargarPoliticaUrl(env = process.env, leerArchivo = null) {
  const allowlist = String(env.BARRY_URL_ALLOWLIST || "")
    .split(",")
    .map(normalizarPatron)
    .filter(Boolean);
  const blocklist = String(env.BARRY_URL_BLOCKLIST || "")
    .split(",")
    .map(normalizarPatron)
    .filter(Boolean);
  let extra = null;
  if (typeof leerArchivo === "function") {
    try {
      extra = leerArchivo();
    } catch { extra = null; }
  }
  for (const patron of Array.isArray(extra?.allowlist) ? extra.allowlist : []) {
    const p = normalizarPatron(patron);
    if (p) allowlist.push(p);
  }
  for (const patron of Array.isArray(extra?.blocklist) ? extra.blocklist : []) {
    const p = normalizarPatron(patron);
    if (p) blocklist.push(p);
  }
  return {
    allowlist: [...new Set(allowlist)],
    blocklist: [...new Set(blocklist)],
    enterprise: allowlist.length > 0 || blocklist.length > 0,
  };
}

/**
 * @returns {{permitido: boolean, motivo: string|null}}
 */
function evaluarUrl(url, politica) {
  let parsed;
  try { parsed = new URL(String(url)); } catch { return { permitido: false, motivo: "url_invalida" }; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { permitido: false, motivo: "protocolo" };
  }
  const host = parsed.hostname.toLowerCase();
  if (HOSTS_PROHIBIDOS.has(host) || host.endsWith(".local")) {
    return { permitido: false, motivo: "host_prohibido" };
  }
  const blocklist = Array.isArray(politica?.blocklist) ? politica.blocklist : [];
  if (blocklist.some((p) => coincideHost(host, p))) {
    return { permitido: false, motivo: "blocklist" };
  }
  const allowlist = Array.isArray(politica?.allowlist) ? politica.allowlist : [];
  if (allowlist.length > 0 && !allowlist.some((p) => coincideHost(host, p))) {
    return { permitido: false, motivo: "allowlist" };
  }
  return { permitido: true, motivo: null };
}

module.exports = { cargarPoliticaUrl, evaluarUrl, coincideHost, normalizarPatron };
