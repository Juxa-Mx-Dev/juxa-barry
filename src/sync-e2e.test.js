"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizarCodigo, derivarDeCodigo, cifrarItem, descifrarItem } = require("./sync-e2e");

const RAPIDO = { N: 1024 };
const CODIGO = "ABCD-EFGH-IJKL";

test("normalizarCodigo ignora separadores y mayúsculas", () => {
  assert.equal(normalizarCodigo(" abcd-efgh "), "ABCDEFGH");
  assert.equal(normalizarCodigo("AB CD EF"), "ABCDEF");
});

test("derivarDeCodigo: mismo código → mismo par en dos dispositivos", () => {
  const a = derivarDeCodigo(CODIGO, RAPIDO);
  const b = derivarDeCodigo("abcd efgh ijkl", RAPIDO);
  assert.equal(a.syncId, b.syncId);
  assert.ok(a.encKey.equals(b.encKey));
  assert.match(a.syncId, /^[a-z0-9]{32}$/); // 32 hex, válido para x-sync-owner
});

test("derivarDeCodigo: códigos distintos → claves distintas", () => {
  const a = derivarDeCodigo(CODIGO, RAPIDO);
  const b = derivarDeCodigo("ZZZZ-ZZZZ-ZZZZ", RAPIDO);
  assert.notEqual(a.syncId, b.syncId);
  assert.equal(a.encKey.equals(b.encKey), false);
});

test("derivarDeCodigo: código corto → error", () => {
  assert.throws(() => derivarDeCodigo("abc", RAPIDO), /codigo_corto/);
});

test("cifrar/descifrar round-trip", () => {
  const { encKey } = derivarDeCodigo(CODIGO, RAPIDO);
  const obj = { url: "https://juxa.io", titulo: "JUXA", n: 42 };
  const sobre = cifrarItem(encKey, obj);
  assert.equal(typeof sobre.ciphertext, "string");
  assert.equal(typeof sobre.nonce, "string");
  assert.deepEqual(descifrarItem(encKey, sobre), obj);
});

test("descifrar con clave equivocada falla (E2E real)", () => {
  const { encKey } = derivarDeCodigo(CODIGO, RAPIDO);
  const { encKey: otra } = derivarDeCodigo("OTRO-CODIGO-9999", RAPIDO);
  const sobre = cifrarItem(encKey, { secreto: true });
  assert.throws(() => descifrarItem(otra, sobre));
});
