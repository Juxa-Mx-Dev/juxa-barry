"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { fortaleza, diagnosticarHygiene, resumenHygiene } = require("./password-hygiene");

const DIA = 86400000;

test("fortaleza clasifica por entropía", () => {
  assert.equal(fortaleza("abc"), "débil");
  assert.equal(fortaleza("Abcd1234!"), "media");
  assert.equal(fortaleza("Abcd1234!Abcd1234!"), "fuerte");
});

test("diagnostica antigüedad, reutilización y debilidad", () => {
  const ahora = 10 * DIA;
  const items = [
    { id: "a", password: "Abcd1234!", updatedAt: ahora - 200 * DIA }, // antigua
    { id: "b", password: "Abcd1234!", updatedAt: ahora - 1 * DIA },   // reutilizada con a
    { id: "c", password: "abc", updatedAt: ahora - 1 * DIA },          // débil
  ];
  const alertas = diagnosticarHygiene(items, { ahora, maxDias: 180 });
  const tipos = (id) => alertas.filter((x) => x.id === id).map((x) => x.tipo);
  assert.ok(tipos("a").includes("antigua"));
  assert.ok(tipos("a").includes("reutilizada"));
  assert.ok(tipos("b").includes("reutilizada"));
  assert.ok(tipos("c").includes("debil"));
});

test("resumen cuenta por tipo", () => {
  const r = resumenHygiene([{ tipo: "antigua" }, { tipo: "antigua" }, { tipo: "debil" }]);
  assert.equal(r.total, 3);
  assert.equal(r.porTipo.antigua, 2);
  assert.equal(r.porTipo.debil, 1);
});
