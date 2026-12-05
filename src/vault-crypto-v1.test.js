"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { cifrarV1, descifrarV1 } = require("./vault-crypto-v1");

test("v1: round-trip PBKDF2-SHA256 + AES-256-GCM", () => {
  const env = cifrarV1("master-pass", JSON.stringify({ user: "a", pass: "s" }));
  assert.equal(env.metadata.v, 1);
  assert.equal(env.metadata.kdf.algo, "PBKDF2-SHA256");
  assert.equal(env.metadata.kdf.iter, 310000);
  assert.ok(env.ciphertext && env.nonce);
  assert.equal(descifrarV1("master-pass", env), JSON.stringify({ user: "a", pass: "s" }));
});

test("v1: master incorrecta falla (auth tag)", () => {
  const env = cifrarV1("correcta", "hola");
  assert.throws(() => descifrarV1("incorrecta", env));
});

test("v1: salt en metadata.kdf permite descifrar sin salt local", () => {
  const env = cifrarV1("m", "x");
  const copia = { ciphertext: env.ciphertext, nonce: env.nonce, metadata: env.metadata };
  assert.equal(descifrarV1("m", copia), "x");
});
