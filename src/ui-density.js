"use strict";

/**
 * Personalización de UI (core puro): densidad de la barra de pestañas.
 * Devuelve el CSS del modo compacto (o "" para cómodo). Additive y reversible.
 */

function cssDensidad(compacta) {
  if (!compacta) return "";
  return [
    ".densidad-compacta .barry-tabs { height: 26px; }",
    ".densidad-compacta .barry-tab { height: 24px; font-size: 11px; }",
    ".densidad-compacta .barry-tab .tab-label { font-size: 11px; }",
  ].join("\n");
}

function modoDensidad(valor) {
  return valor === "compacta" ? "compacta" : "comoda";
}

module.exports = { cssDensidad, modoDensidad };
