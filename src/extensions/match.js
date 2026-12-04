"use strict";

/**
 * Match patterns de extensiones, acotados a HTTP(S).
 *
 * Gramática soportada:
 *   <all_urls>
 *   *://<host>/<path>       (* = http y https)
 *   http://<host>/<path>
 *   https://<host>/<path>
 *
 * <host> puede ser `*`, `*.dominio` o un host exacto. El path debe empezar
 * con `/` y admite `*` como comodín. Barry no inyecta en file:, ftp:,
 * about: ni esquemas internos, por eso esos patrones se rechazan al instalar.
 */

const TODO_URL = "<all_urls>";
const PATRON = /^(\*|https?):\/\/(\*|\*\.[^/:*]+|[^/:*]+)(\/[^\s]*)$/i;

function normalizarPatron(patron) {
  const valor = String(patron || "").trim();
  if (!valor) return null;
  if (valor.toLowerCase() === TODO_URL) return TODO_URL;
  const coincidencia = PATRON.exec(valor);
  if (!coincidencia) return null;
  const esquema = coincidencia[1].toLowerCase();
  const host = coincidencia[2].toLowerCase();
  const ruta = coincidencia[3];
  if (!host || ruta[0] !== "/") return null;
  return `${esquema}://${host}${ruta}`;
}

function patronValido(patron) {
  return normalizarPatron(patron) !== null;
}

function escaparRegex(texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function regexRuta(ruta) {
  const partes = String(ruta).split("*").map(escaparRegex);
  return new RegExp(`^${partes.join(".*")}$`);
}

function hostPermitido(host, patronHost) {
  if (patronHost === "*") return true;
  if (patronHost.startsWith("*.")) {
    const base = patronHost.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === patronHost;
}

/**
 * @param {string} patron
 * @param {string} url
 * @returns {boolean}
 */
function coincidePatron(patron, url) {
  const normalizado = normalizarPatron(patron);
  if (!normalizado) return false;

  let destino;
  try {
    destino = new URL(String(url));
  } catch {
    return false;
  }
  if (destino.protocol !== "http:" && destino.protocol !== "https:") return false;

  if (normalizado === TODO_URL) return true;

  const coincidencia = PATRON.exec(normalizado);
  if (!coincidencia) return false;
  const esquema = coincidencia[1].toLowerCase();
  const host = coincidencia[2].toLowerCase();
  const ruta = coincidencia[3];

  const esquemaDestino = destino.protocol.replace(":", "").toLowerCase();
  if (esquema !== "*" && esquema !== esquemaDestino) return false;
  if (!hostPermitido(destino.hostname.toLowerCase(), host)) return false;
  return regexRuta(ruta).test(destino.pathname);
}

function coincideAlguno(patrones, url) {
  return Array.isArray(patrones) && patrones.some((patron) => coincidePatron(patron, url));
}

module.exports = {
  TODO_URL,
  normalizarPatron,
  patronValido,
  coincidePatron,
  coincideAlguno,
};
