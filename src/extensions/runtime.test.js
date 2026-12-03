"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizarPatron, patronValido, coincidePatron, coincideAlguno } = require("./match");
const { paginaPermitida, seleccionarParaUrl } = require("./runtime");

test("acepta y normaliza los patrones soportados", () => {
  assert.equal(normalizarPatron("<all_urls>"), "<all_urls>");
  assert.equal(normalizarPatron("*://*.Example.com/*"), "*://*.example.com/*");
  assert.equal(normalizarPatron("https://example.com/app/*"), "https://example.com/app/*");
  assert.equal(patronValido("http://localhost/*"), true);
});

test("rechaza esquemas y formas no soportadas", () => {
  for (const patron of ["file:///*", "ftp://example.com/*", "https://example.com", "https://*.example.com", "", null]) {
    assert.equal(normalizarPatron(patron), null, String(patron));
  }
});

test("match pattern aplica esquema, host y path", () => {
  assert.equal(coincidePatron("https://example.com/*", "https://example.com/a/b?x=1"), true);
  assert.equal(coincidePatron("https://example.com/*", "http://example.com/a"), false);
  assert.equal(coincidePatron("*://example.com/foo/*", "http://example.com/foo/bar"), true);
  assert.equal(coincidePatron("*://example.com/foo/*", "https://example.com/otro"), false);
  assert.equal(coincidePatron("https://*.example.com/*", "https://a.example.com/x"), true);
  assert.equal(coincidePatron("https://*.example.com/*", "https://example.com/x"), true);
  assert.equal(coincidePatron("https://example.com/*", "https://sub.example.com/x"), false);
  assert.equal(coincidePatron("<all_urls>", "https://cualquier.sitio/ruta"), true);
  assert.equal(coincidePatron("<all_urls>", "file:///tmp/x"), false);
});

test("coincideAlguno tolera listas vacías o inválidas", () => {
  assert.equal(coincideAlguno([], "https://example.com"), false);
  assert.equal(coincideAlguno(null, "https://example.com"), false);
  assert.equal(coincideAlguno(["https://example.com/*"], "https://example.com"), true);
});

function extension(extra = {}) {
  return {
    id: "ext_demo-12345678",
    name: "Demo",
    enabled: true,
    contentScripts: [{ matches: ["https://example.com/*"], js: ["content.js"], css: [], runAt: "document_idle" }],
    ...extra,
  };
}

test("paginaPermitida exige HTTP(S) y respeta la política de URL", () => {
  assert.equal(paginaPermitida("https://example.com/x"), true);
  assert.equal(paginaPermitida("http://localhost/x"), false);
  assert.equal(paginaPermitida("file:///tmp/x"), false);
  assert.equal(paginaPermitida("https://example.com/x", { allowlist: ["otro.com"], blocklist: [] }), false);
  assert.equal(paginaPermitida("https://example.com/x", { allowlist: ["example.com"], blocklist: [] }), true);
  assert.equal(paginaPermitida("https://example.com/x", { allowlist: [], blocklist: ["example.com"] }), false);
});

test("seleccionarParaUrl filtra por enabled, privada, URL y runAt", () => {
  const activa = extension();
  assert.equal(seleccionarParaUrl([activa], "https://example.com/a").length, 1);
  assert.equal(seleccionarParaUrl([activa], "https://example.com/a", { privada: true }).length, 0);
  assert.equal(seleccionarParaUrl([extension({ enabled: false })], "https://example.com/a").length, 0);
  assert.equal(seleccionarParaUrl([activa], "https://otro.com/a").length, 0);
  assert.equal(seleccionarParaUrl([activa], "https://example.com/a", { runAt: "document_end" }).length, 0);
  assert.equal(seleccionarParaUrl([activa], "https://example.com/a", { runAt: "document_idle" }).length, 1);
});

test("seleccionarParaUrl devuelve solo los content scripts que coinciden", () => {
  const activa = extension({
    contentScripts: [
      { matches: ["https://example.com/*"], js: ["a.js"], css: [], runAt: "document_idle" },
      { matches: ["https://otro.com/*"], js: ["b.js"], css: [], runAt: "document_idle" },
      { matches: ["<all_urls>"], js: ["c.js"], css: [], runAt: "document_end" },
    ],
  });
  const resultado = seleccionarParaUrl([activa], "https://example.com/x", { runAt: "document_idle" });
  assert.equal(resultado.length, 1);
  assert.deepEqual(resultado[0].contentScripts.map((s) => s.js[0]), ["a.js"]);
});
