"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { indiceTab } = require("./tab-shortcuts");

test("1..8 mapean a índices 0..7", () => {
  for (let n = 1; n <= 8; n += 1) {
    assert.equal(indiceTab(String(n), 10), n - 1);
  }
});

test("9 apunta siempre a la última pestaña", () => {
  assert.equal(indiceTab("9", 3), 2);
  assert.equal(indiceTab("9", 12), 11);
  assert.equal(indiceTab("9", 1), 0);
});

test("acepta el code de Chromium DigitN", () => {
  assert.equal(indiceTab("Digit4", 8), 3);
  assert.equal(indiceTab("Digit9", 8), 7);
});

test("fuera de rango o entrada inválida devuelve -1", () => {
  assert.equal(indiceTab("5", 4), -1);
  assert.equal(indiceTab("0", 5), -1);
  assert.equal(indiceTab("", 5), -1);
  assert.equal(indiceTab("a", 5), -1);
  assert.equal(indiceTab("1", 0), -1);
  assert.equal(indiceTab("1", -2), -1);
});
