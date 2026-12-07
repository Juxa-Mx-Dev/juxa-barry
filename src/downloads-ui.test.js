"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { formatearBytes, progresoDescarga, etiquetaEstado } = require("./downloads-ui");

test("formatearBytes cubre B, KB, MB y GB", () => {
  assert.equal(formatearBytes(0), "0 B");
  assert.equal(formatearBytes(512), "512 B");
  assert.equal(formatearBytes(2048), "2.0 KB");
  assert.equal(formatearBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatearBytes(3 * 1024 * 1024 * 1024), "3.0 GB");
});

test("formatearBytes devuelve vacío para entradas inválidas", () => {
  assert.equal(formatearBytes(-1), "");
  assert.equal(formatearBytes(NaN), "");
  assert.equal(formatearBytes(null), "");
  assert.equal(formatearBytes("x"), "");
});

test("progresoDescarga acota 0..100 y devuelve null sin total", () => {
  assert.equal(progresoDescarga(50, 100), 50);
  assert.equal(progresoDescarga(200, 100), 100);
  assert.equal(progresoDescarga(-5, 100), 0);
  assert.equal(progresoDescarga(50, 0), null);
  assert.equal(progresoDescarga(50, null), null);
});

test("etiquetaEstado traduce estados conocidos y conserva el resto", () => {
  assert.equal(etiquetaEstado("completed"), "Completada");
  assert.equal(etiquetaEstado("downloading"), "Descargando");
  assert.equal(etiquetaEstado("otro"), "otro");
});
