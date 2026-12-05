"use strict";

/**
 * Web panel (core puro): divide el área de página entre la página y un panel
 * lateral derecho de ancho fijo. Math pura; el layout de Electron la consume.
 */

function boundsPanelLateral(base, ancho) {
  const b = base && typeof base === "object" ? base : { x: 0, y: 0, width: 0, height: 0 };
  const x = Number(b.x) || 0;
  const y = Number(b.y) || 0;
  const width = Math.max(0, Number(b.width) || 0);
  const height = Math.max(0, Number(b.height) || 0);
  const deseado = Number.isFinite(ancho) ? ancho : 360;
  // Entre 240 y (width - 240) para no dejar la página sin espacio.
  const anchoPanel = Math.min(Math.max(240, deseado), Math.max(240, width - 240));
  const anchoPagina = Math.max(0, width - anchoPanel);
  return {
    pagina: { x, y, width: anchoPagina, height },
    panel: { x: x + anchoPagina, y, width: anchoPanel, height },
  };
}

module.exports = { boundsPanelLateral };
