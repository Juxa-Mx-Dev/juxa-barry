"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cssTabsVerticales, cssTabsHorizontales } = require("./layout-tabs");

test("cssTabsVerticales produce layout de columna", () => {
  const css = cssTabsVerticales();
  assert.match(css, /\.tabs-verticales \.barry-tabs/);
  assert.match(css, /flex-direction: column/);
  assert.match(css, /width: 220px/);
  assert.match(css, /\.tabs-verticales \.barry-tab/);
});

test("cssTabsHorizontales revierte a fila", () => {
  const css = cssTabsHorizontales();
  assert.match(css, /flex-direction: row/);
  assert.match(css, /width: auto/);
});
