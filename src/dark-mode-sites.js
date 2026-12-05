"use strict";

/**
 * Modo oscuro forzado para sitios sin tema oscuro (opt-in).
 * Invierte la página y re-invierte imágenes/vídeo para que se vean normales.
 * Respeta prefers-reduced-motion (solo color, sin animación) y es reversible.
 */

function cssDarkForzado() {
  const giro = "invert(1) hue-rotate(180deg)";
  return [
    `html { filter: ${giro} !important; background: #fff !important; }`,
    `img, video, picture, canvas, svg, [style*="background-image"] { filter: ${giro} !important; }`,
  ].join("\n");
}

module.exports = { cssDarkForzado };
