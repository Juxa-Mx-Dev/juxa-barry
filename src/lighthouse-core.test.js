"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { esElegibleLighthouse, categoriasLighthouse } = require("./lighthouse-core");

test("solo http/https es elegible para Lighthouse", () => {
  assert.equal(esElegibleLighthouse("https://a.com"), true);
  assert.equal(esElegibleLighthouse("http://a.com"), true);
  assert.equal(esElegibleLighthouse("file:///x"), false);
  assert.equal(esElegibleLighthouse("about:blank"), false);
});

test("categorías de Lighthouse definidas", () => {
  assert.deepEqual(categoriasLighthouse(), ["performance", "accessibility", "best-practices", "seo"]);
});
