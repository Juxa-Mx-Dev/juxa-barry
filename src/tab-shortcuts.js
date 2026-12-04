"use strict";

/**
 * Atajos de pestaña Cmd/Ctrl+1..9 (paridad con Chrome/DDG).
 *
 * Puro y sin Electron: recibe el `key`/`code` del evento y el total de
 * pestañas, y devuelve el índice 0-based de la pestaña destino o -1.
 * - 1..8 → pestañas 1..8 (índices 0..7).
 * - 9   → última pestaña.
 * Acepta tanto "5" como "Digit5" (el `code` de Chromium es estable ante Shift).
 */
function indiceTab(tecla, total) {
  if (!Number.isInteger(total) || total <= 0) return -1;
  const crudo = String(tecla ?? "");
  const porCodigo = /^Digit([1-9])$/.exec(crudo);
  const porTecla = /^[1-9]$/.test(crudo) ? crudo : null;
  const digito = porCodigo ? porCodigo[1] : porTecla;
  if (!digito) return -1;
  const n = Number(digito);
  if (n === 9) return total - 1;
  if (n > total) return -1;
  return n - 1;
}

module.exports = { indiceTab };
