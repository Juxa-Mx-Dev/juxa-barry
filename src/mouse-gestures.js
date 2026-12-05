"use strict";

/**
 * Gestos de ratón (core puro). Clasifica un trazo (lista de puntos) en un
 * gesto direccional y lo mapea a una acción del navegador.
 * Sin DOM ni Electron: se prueba en mouse-gestures.test.js.
 */

const DIRECCIONES = {
  L: "izquierda",
  R: "derecha",
  U: "arriba",
  D: "abajo",
};

// Acciones por gesto (4 direcciones + combinaciones tipo L).
const ACCIONES = {
  L: "atras",
  R: "adelante",
  U: "recargar",
  D: "nueva-pestana",
  DR: "cerrar-pestana",
  DL: "reabrir-pestana",
  UR: "recargar",
  UL: "atras",
};

const UMBRAL_DEFECTO = 30;

function direccionDominante(dx, dy, umbral) {
  if (Math.hypot(dx, dy) < umbral) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : (dy > 0 ? "D" : "U");
}

/**
 * Convierte los puntos del trazo en un gesto (secuencia de direcciones
 * colapsando repetidas). Ej: [L] → "L"; un codo derecha-abajo → "DR".
 */
function gestoDePuntos(puntos, { umbral = UMBRAL_DEFECTO, segmentoMin = 20 } = {}) {
  if (!Array.isArray(puntos) || puntos.length < 2) return "";
  const dirs = [];
  for (let i = 1; i < puntos.length; i += 1) {
    const dx = Number(puntos[i].x) - Number(puntos[i - 1].x);
    const dy = Number(puntos[i].y) - Number(puntos[i - 1].y);
    if (Math.hypot(dx, dy) < segmentoMin) continue;
    const dir = direccionDominante(dx, dy, 0);
    if (!dir) continue;
    if (dirs[dirs.length - 1] !== dir) dirs.push(dir);
  }
  if (!dirs.length) return "";
  // Colapsa a las dos primeras direcciones (suficiente para gestos tipo L).
  const gesto = dirs.slice(0, 2).join("");
  return gesto.length >= 2 && Math.hypot(Number(puntos.at(-1).x) - Number(puntos[0].x), Number(puntos.at(-1).y) - Number(puntos[0].y)) < umbral
    ? ""
    : gesto;
}

function accionDeGesto(gesto) {
  return ACCIONES[gesto] || null;
}

function accionDePuntos(puntos, opts) {
  return accionDeGesto(gestoDePuntos(puntos, opts));
}

module.exports = { DIRECCIONES, ACCIONES, direccionDominante, gestoDePuntos, accionDeGesto, accionDePuntos };
