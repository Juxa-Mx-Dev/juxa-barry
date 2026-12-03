"use strict";

/**
 * Construcción de sugerencias del omnibox a partir de los stores locales.
 * Módulo puro (sin DOM, sin IPC, sin red): fácil de testear.
 * - Favoritos primero; historial después, sin duplicar URLs.
 * - Filtro por título/URL, insensible a mayúsculas.
 * - Fila de acción "Buscar …" solo cuando hay consulta.
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.BarrySuggestions = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const LIMITE_POR_DEFECTO = 6;

  function texto(valor) {
    return typeof valor === "string" ? valor : "";
  }

  function hostDe(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function normalizar(item, tipo) {
    const url = texto(item?.url);
    if (!/^https?:\/\//i.test(url)) return null;
    return {
      tipo,
      url,
      title: texto(item?.title).trim() || url,
      host: hostDe(url),
    };
  }

  function coincide(item, consulta) {
    if (!consulta) return true;
    return `${item.title} ${item.url}`.toLowerCase().includes(consulta);
  }

  /**
   * @param {object} entrada
   * @param {string} [entrada.query]
   * @param {Array} [entrada.favoritos]
   * @param {Array} [entrada.historial]
   * @param {number} [entrada.limit]
   * @returns {{search: {tipo:"buscar", consulta:string}|null, items: Array}}
   */
  function construirSugerencias({ query = "", favoritos = [], historial = [], limit = LIMITE_POR_DEFECTO } = {}) {
    const consulta = texto(query).trim();
    const consultaNorm = consulta.toLowerCase();
    const tope = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : LIMITE_POR_DEFECTO;
    const vistos = new Set();
    const items = [];

    const agregar = (item, tipo) => {
      const entrada = normalizar(item, tipo);
      if (!entrada || vistos.has(entrada.url) || !coincide(entrada, consultaNorm)) return;
      vistos.add(entrada.url);
      items.push(entrada);
    };

    for (const favorito of Array.isArray(favoritos) ? favoritos : []) agregar(favorito, "favorito");
    for (const visita of Array.isArray(historial) ? historial : []) agregar(visita, "historial");

    // Entidades primero ("you" → YouTube), luego historial/favoritos.
    const precision = typeof require === "function"
      ? require("./search-precision")
      : (typeof raiz !== "undefined" ? raiz.BarryPrecision : null);
    const entidades = [];
    if (precision?.autocompletar) {
      for (const sugerencia of precision.autocompletar(consulta, { limit: 2 })) {
        if (sugerencia.tipo !== "entidad") continue;
        if (vistos.has(sugerencia.url)) continue;
        vistos.add(sugerencia.url);
        entidades.push({
          tipo: "entidad",
          url: sugerencia.url,
          title: sugerencia.texto,
          host: sugerencia.host,
          entidad: sugerencia.entidad,
        });
      }
    }

    return {
      search: consulta ? { tipo: "buscar", consulta } : null,
      items: [...entidades, ...items].slice(0, tope),
    };
  }

  return { construirSugerencias, LIMITE_POR_DEFECTO };
});
