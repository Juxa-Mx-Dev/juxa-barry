"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  kdfNuevo,
  normalizarKdf,
  derivarClave,
  cifrarConClave,
  descifrarConClave,
  aadBoveda,
} = require("./vault-crypto");

const RAPIDO = { N: 1024, r: 8, p: 1 };

test("kdf nuevo genera sal y deriva la misma clave de forma determinista", () => {
  const kdf = kdfNuevo(RAPIDO);
  assert.equal(Buffer.from(kdf.sal, "base64").length, 16);
  const a = derivarClave("frase maestra larga", kdf);
  const b = derivarClave("frase maestra larga", kdf);
  assert.equal(a.length, 32);
  assert.deepEqual(a, b);
  const otro = derivarClave("frase maestra larga", kdfNuevo(RAPIDO));
  assert.notDeepEqual(a, otro);
});

test("normalizarKdf rechaza parámetros fuera de límites", () => {
  assert.throws(() => normalizarKdf({ N: 1000, r: 8, p: 1, sal: "x" }), /kdf_invalido/);
  assert.throws(() => normalizarKdf({ N: 1024, r: 99, p: 1, sal: "x" }), /kdf_invalido/);
  assert.throws(() => normalizarKdf({ N: 1024, r: 8, p: 1 }), /kdf_invalido/);
  const bueno = kdfNuevo(RAPIDO);
  assert.deepEqual(normalizarKdf(bueno), bueno);
});

test("AES-256-GCM cifra y descifra con AAD", () => {
  const kdf = kdfNuevo(RAPIDO);
  const clave = derivarClave("secreto", kdf);
  const aad = aadBoveda(kdf);
  const sobre = cifrarConClave(clave, "contenido de la bóveda", aad);
  assert.equal(Buffer.from(sobre.iv, "base64").length, 12);
  assert.equal(Buffer.from(sobre.tag, "base64").length, 16);
  assert.equal(descifrarConClave(clave, sobre, aad), "contenido de la bóveda");
});

test("GCM falla con clave incorrecta, datos alterados o AAD distinto", () => {
  const kdf = kdfNuevo(RAPIDO);
  const clave = derivarClave("secreto", kdf);
  const aad = aadBoveda(kdf);
  const sobre = cifrarConClave(clave, "contenido", aad);
  const otra = derivarClave("otra clave", kdf);
  assert.throws(() => descifrarConClave(otra, sobre, aad), /descifrado_fallido/);

  const alterado = { ...sobre, datos: Buffer.from("basura").toString("base64") };
  assert.throws(() => descifrarConClave(clave, alterado, aad), /descifrado_fallido/);
  assert.throws(() => descifrarConClave(clave, sobre, `${aad}|cambio`), /descifrado_fallido/);
});

test("clave y sobre inválidos se rechazan sin descifrar", () => {
  const kdf = kdfNuevo(RAPIDO);
  const clave = derivarClave("secreto", kdf);
  assert.throws(() => cifrarConClave(Buffer.alloc(16), "x"), /clave_invalida/);
  assert.throws(() => descifrarConClave(clave, { iv: "x", tag: "y", datos: "z" }), /sobre_invalido/);
});
