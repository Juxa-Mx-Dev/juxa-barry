"use strict";

/**
 * Lighthouse core (puro). Decide si la pestaña activa es elegible para auditar
 * y qué categorías reportar. La ejecución real usa el protocolo CDP/paquete
 * lighthouse (infra; no aquí).
 */

function esElegibleLighthouse(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function categoriasLighthouse() {
  return ["performance", "accessibility", "best-practices", "seo"];
}

module.exports = { esElegibleLighthouse, categoriasLighthouse };
