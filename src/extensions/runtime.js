"use strict";

/**
 * Selección pura de content scripts para una URL.
 * Condiciones: extensión activa, pestaña no privada, URL HTTP(S) permitida por
 * la política de Barry y coincidencia con algún match pattern.
 * No toca Electron ni el filesystem.
 */

const { evaluarUrl } = require("../url-policy");
const { coincideAlguno } = require("./match");

function paginaPermitida(url, politica) {
  const texto = String(url || "");
  if (!/^https?:\/\//i.test(texto)) return false;
  return evaluarUrl(texto, politica || { allowlist: [], blocklist: [] }).permitido === true;
}

function seleccionarParaUrl(extensiones, url, { privada = false, politica = null, runAt = null } = {}) {
  if (privada) return [];
  if (!paginaPermitida(url, politica)) return [];
  const salida = [];
  for (const extension of Array.isArray(extensiones) ? extensiones : []) {
    if (!extension || extension.enabled === false) continue;
    const contentScripts = (Array.isArray(extension.contentScripts) ? extension.contentScripts : []).filter((script) => {
      if (!script || !coincideAlguno(script.matches, url)) return false;
      if (runAt !== null && script.runAt !== runAt) return false;
      return true;
    });
    if (contentScripts.length > 0) salida.push({ extension, contentScripts });
  }
  return salida;
}

module.exports = { paginaPermitida, seleccionarParaUrl };
