"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { generarPassword, generarPassphrase, fuerza, MINIMO, MAXIMO } = require("./password-generator");

test("respeta longitud y límites", () => {
  assert.equal(generarPassword({ longitud: 24 }).length, 24);
  assert.equal(generarPassword({ longitud: 2 }).length, MINIMO);
  assert.equal(generarPassword({ longitud: 999 }).length, MAXIMO);
});

test("incluye al menos un carácter de cada grupo activo", () => {
  for (let i = 0; i < 30; i += 1) {
    const p = generarPassword({ longitud: 16, rnd: () => Math.floor(Math.random() * 1e9) });
    assert.match(p, /[A-Z]/);
    assert.match(p, /[a-z]/);
    assert.match(p, /[0-9]/);
    assert.match(p, /[^A-Za-z0-9]/);
  }
});

test("evita ambiguos cuando se pide", () => {
  for (let i = 0; i < 20; i += 1) {
    const p = generarPassword({ longitud: 32, evitarAmbiguos: true });
    assert.ok(!/[Il1O0o]/.test(p), p);
  }
});

test("passphrase legible", () => {
  const p = generarPassphrase({ palabras: 5, separador: "-" });
  assert.equal(p.split("-").length, 5);
});

test("fuerza honesta por longitud", () => {
  assert.equal(fuerza("abc").nivel, "débil");
  assert.equal(fuerza("A1b2C3d4E5f6G7h8").nivel, "fuerte");
});
