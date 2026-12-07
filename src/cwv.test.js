"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const {
  METRICAS,
  registrarMuestra,
  p75,
  resumenOrigen,
  parsearMuestra,
  origenDeUrl,
  CWVStore,
} = require("./cwv");

test("parsearMuestra valida métricas numéricas y rechaza basura", () => {
  assert.deepEqual(parsearMuestra({ lcp: 2500, cls: 0.1, inp: 200, ttfb: 300, fcp: 1200 }), {
    lcp: 2500, cls: 0.1, inp: 200, ttfb: 300, fcp: 1200,
  });
  assert.deepEqual(parsearMuestra({ lcp: -1, cls: "x" }), null);
  assert.equal(parsearMuestra(null), null);
  assert.equal(parsearMuestra("no"), null);
});

test("registrarMuestra acota el buffer y calcula suma", () => {
  const agregado = {};
  for (let i = 1; i <= 210; i += 1) registrarMuestra(agregado, "lcp", i);
  assert.equal(agregado.lcp.n, 210);
  assert.equal(agregado.lcp.valores.length, 200);
  assert.equal(agregado.lcp.valores[0], 11, "descarta las muestras más antiguas");
});

test("p75 devuelve el percentil correcto", () => {
  assert.equal(p75([1, 2, 3, 4, 5, 6, 7, 8]), 6);
  assert.equal(p75([]), null);
});

test("resumenOrigen calcula media y p75 por métrica", () => {
  const agregado = {};
  for (let i = 1; i <= 10; i += 1) registrarMuestra(agregado, "ttfb", i * 10);
  const resumen = resumenOrigen(agregado);
  assert.equal(resumen.ttfb.n, 10);
  assert.equal(resumen.ttfb.media, 55);
});

test("origenDeUrl solo acepta http/https", () => {
  assert.equal(origenDeUrl("https://juxa.io/articulo"), "https://juxa.io");
  assert.equal(origenDeUrl("http://example.com/x"), "http://example.com");
  assert.equal(origenDeUrl("file:///tmp/x"), null);
  assert.equal(origenDeUrl("chrome://x"), null);
});

test("CWVStore persiste y resume por origen", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-cwv-"));
  const store = new CWVStore(path.join(dir, "cwv.json"));
  store.registrar("https://juxa.io", { lcp: 2000, cls: 0.05, ttfb: 400 });
  store.registrar("https://juxa.io", { lcp: 3000, cls: 0.15, ttfb: 500 });
  store.registrar("https://otro.com", { lcp: 1000 });
  const resumen = store.resumen();
  assert.equal(resumen.length, 2);
  const juxa = resumen.find((r) => r.origen === "https://juxa.io");
  assert.equal(juxa.metricas.lcp.n, 2);
  assert.equal(juxa.metricas.lcp.media, 2500);

  // Recarga desde disco.
  const recargado = new CWVStore(path.join(dir, "cwv.json"));
  assert.equal(recargado.resumen().length, 2);
  recargado.limpiar();
  assert.equal(recargado.resumen().length, 0);
});
