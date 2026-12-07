"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { debeMostrarPatrocinado, esPlanDePago } = require("./sponsored-start");

test("patrocinado: requiere opt-in", () => {
  assert.equal(debeMostrarPatrocinado({ enabled: false, plan: "free" }), false);
  assert.equal(debeMostrarPatrocinado({ enabled: true, plan: "free" }), true);
});

test("patrocinado: nunca en planes de pago", () => {
  for (const p of ["pro", "business", "enterprise", "PRO"]) {
    assert.equal(debeMostrarPatrocinado({ enabled: true, plan: p }), false);
    assert.equal(esPlanDePago(p), true);
  }
});

test("patrocinado: plan desconocido/ausente se trata como free", () => {
  assert.equal(debeMostrarPatrocinado({ enabled: true }), true);
  assert.equal(debeMostrarPatrocinado({ enabled: true, plan: "otro" }), true);
});
