"use strict";

/**
 * Split view (core puro): divide el área de página en dos mitades (izquierda
 * activa, derecha dividida). Math pura; el layout de Electron la consume.
 */

function boundsSplitDoble(base) {
  const b = base && typeof base === "object" ? base : { x: 0, y: 0, width: 0, height: 0 };
  const x = Number(b.x) || 0;
  const y = Number(b.y) || 0;
  const width = Math.max(0, Number(b.width) || 0);
  const height = Math.max(0, Number(b.height) || 0);
  const mitad = Math.floor(width / 2);
  return {
    izquierda: { x, y, width: mitad, height },
    derecha: { x: x + mitad, y, width: Math.max(0, width - mitad), height },
  };
}

module.exports = { boundsSplitDoble };
