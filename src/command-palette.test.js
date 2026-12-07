"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ACCIONES, filtrarAcciones } = require("./command-palette");

test("ACCIONES no repite ids", () => {
  assert.equal(new Set(ACCIONES.map((a) => a.id)).size, ACCIONES.length);
});

test("filtrarAcciones vacío devuelve todas", () => {
  assert.equal(filtrarAcciones("").length, ACCIONES.length);
});

test("filtrarAcciones por etiqueta y keywords", () => {
  assert.deepEqual(filtrarAcciones("nueva").map((a) => a.id), ["nueva-pestana"]);
  assert.ok(filtrarAcciones("dark").some((a) => a.id === "modo-oscuro"));
  assert.ok(filtrarAcciones("screenshot").some((a) => a.id === "captura"));
});

test("filtrarAcciones multi-término (AND)", () => {
  const r = filtrarAcciones("forzar oscuro");
  assert.equal(r.length, 1);
  assert.equal(r[0].id, "modo-oscuro");
  assert.equal(filtrarAcciones("xyz-imposible").length, 0);
});
