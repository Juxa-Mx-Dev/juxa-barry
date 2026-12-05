"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { SELECTORES, cssOcultarCookies } = require("./cookie-banners");

test("cssOcultarCookies genera reglas display:none", () => {
  const css = cssOcultarCookies();
  assert.match(css, /display: none !important/);
  assert.ok(css.includes("#onetrust-banner-sdk"));
  assert.ok(css.includes('[class*="cookie-banner" i]'));
});

test("cssOcultarCookies con lista vacía devuelve cadena vacía", () => {
  assert.equal(cssOcultarCookies([]), "");
  assert.equal(cssOcultarCookies(null), "");
});

test("cssOcultarCookies es determinista y agrupa selectores", () => {
  const css = cssOcultarCookies(["#a", "#b"]);
  assert.equal(css, "#a,\n#b { display: none !important; }");
});

test("SELECTORES no repite", () => {
  assert.equal(new Set(SELECTORES).size, SELECTORES.length);
});
