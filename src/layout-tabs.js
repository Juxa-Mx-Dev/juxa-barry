"use strict";

/**
 * Layout de pestañas (core puro). Devuelve el CSS para el modo vertical
 * (opcional) y horizontal (por defecto). La UI lo aplica con una clase en el
 * shell; sin lógica duplicada.
 */

function cssTabsVerticales() {
  return [
    ".tabs-verticales .barry-tabs {",
    "  flex-direction: column;",
    "  height: auto;",
    "  max-height: 60vh;",
    "  width: 220px;",
    "  overflow-y: auto;",
    "  overflow-x: hidden;",
    "  border-right: 1px solid var(--b-line);",
    "}",
    ".tabs-verticales .barry-tab {",
    "  max-width: none;",
    "  width: 100%;",
    "  border-radius: 10px;",
    "}",
  ].join("\n");
}

function cssTabsHorizontales() {
  return ".tabs-verticales .barry-tabs { flex-direction: row; width: auto; max-height: none; border-right: 0; }";
}

module.exports = { cssTabsVerticales, cssTabsHorizontales };
