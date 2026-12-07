"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { puedeUsarPasskeys, metadataPasskey } = require("./passkeys-core");

test("passkeys requiere contexto seguro y no incógnito", () => {
  assert.equal(puedeUsarPasskeys({ seguro: true }), true);
  assert.equal(puedeUsarPasskeys({ seguro: false }), false);
  assert.equal(puedeUsarPasskeys({ seguro: true, privada: true }), false);
  assert.equal(puedeUsarPasskeys({ seguro: true, soportado: false }), false);
});

test("metadataPasskey nunca incluye clave privada", () => {
  const m = metadataPasskey({ id: "p1", rpId: "a.com", userName: "u", createdAt: 10, clavePrivada: "NO" });
  assert.equal(m.id, "p1");
  assert.equal(m.clavePrivada, undefined);
  assert.equal(metadataPasskey({}), null);
});
