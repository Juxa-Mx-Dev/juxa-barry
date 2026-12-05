"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cssDensidad, modoDensidad } = require("./ui-density");

test("cssDensidad compacta reduce altura/fuente", () => {
  const css = cssDensidad(true);
  assert.match(css, /\.densidad-compacta \.barry-tabs/);
  assert.match(css, /height: 26px/);
});

test("cssDensidad cómoda no emite reglas", () => {
  assert.equal(cssDensidad(false), "");
});

test("modoDensidad normaliza", () => {
  assert.equal(modoDensidad("compacta"), "compacta");
  assert.equal(modoDensidad("x"), "comoda");
  assert.equal(modoDensidad(undefined), "comoda");
});
