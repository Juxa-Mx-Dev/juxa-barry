"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { serializar, normalizar, esUrlPersistible, grupoValido } = require("./tab-session");

test("esUrlPersistible acepta http/https/file y rechaza el resto", () => {
  assert.equal(esUrlPersistible("https://juxa.io"), true);
  assert.equal(esUrlPersistible("http://juxa.io"), true);
  assert.equal(esUrlPersistible("file:///tmp/x.html"), true);
  assert.equal(esUrlPersistible("about:blank"), false);
  assert.equal(esUrlPersistible("chrome://settings"), false);
  assert.equal(esUrlPersistible(""), false);
});

test("grupoValido solo acepta los grupos de la paleta", () => {
  assert.equal(grupoValido("azul"), "azul");
  assert.equal(grupoValido("morado"), "morado");
  assert.equal(grupoValido("naranja"), null);
  assert.equal(grupoValido(null), null);
});

test("serializar conserva pinned/grupo/muted y omite incógnito", () => {
  const tabs = [
    { id: "tab_1", url: "https://a.com", pinned: true, grupo: "azul", muted: true, privada: false },
    { id: "tab_2", url: "https://b.com", pinned: false, grupo: null, muted: false, privada: true },
    { id: "tab_3", url: "https://c.com", pinned: false, grupo: "verde", muted: false, privada: false },
  ];
  const resultado = serializar(tabs, "tab_3");
  assert.equal(resultado.tabs.length, 2);
  assert.deepEqual(resultado.tabs[0], { url: "https://a.com", pinned: true, grupo: "azul", muted: true });
  assert.deepEqual(resultado.tabs[1], { url: "https://c.com", pinned: false, grupo: "verde", muted: false });
  assert.equal(resultado.activeIndex, 1);
});

test("serializar ubica activeIndex sobre la lista filtrada", () => {
  const tabs = [
    { id: "tab_1", url: "about:blank" },
    { id: "tab_2", url: "https://activa.com" },
  ];
  const resultado = serializar(tabs, "tab_2");
  assert.equal(resultado.tabs.length, 1);
  assert.equal(resultado.activeIndex, 0);
});

test("normalizar lee el formato legado { urls }", () => {
  const resultado = normalizar({ urls: ["https://a.com", "chrome://x"], activeIndex: 1 });
  assert.equal(resultado.tabs.length, 1);
  assert.deepEqual(resultado.tabs[0], { url: "https://a.com", pinned: false, grupo: null, muted: false });
  assert.equal(resultado.activeIndex, 1);
});

test("normalizar valida y sanea grupos y booleanos", () => {
  const resultado = normalizar({
    tabs: [
      { url: "https://a.com", pinned: 1, grupo: "azul", muted: "sí" },
      { url: "https://b.com", grupo: "inventado", muted: false },
    ],
    activeIndex: 0,
  });
  assert.deepEqual(resultado.tabs[0], { url: "https://a.com", pinned: true, grupo: "azul", muted: true });
  assert.deepEqual(resultado.tabs[1], { url: "https://b.com", pinned: false, grupo: null, muted: false });
});

test("normalizar devuelve null ante documentos no usables", () => {
  assert.equal(normalizar(null), null);
  assert.equal(normalizar({}), null);
  assert.equal(normalizar([]), null);
  assert.equal(normalizar({ tabs: "no" }), null);
});
