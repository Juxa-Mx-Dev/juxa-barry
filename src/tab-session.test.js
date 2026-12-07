"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { serializar, normalizar, serializarVentanas, normalizarVentanas, esUrlPersistible, grupoValido } = require("./tab-session");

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

test("serializarVentanas persiste bounds y tabs por ventana y omite incógnito", () => {
  const ventanas = [
    {
      bounds: { x: 10, y: 20, width: 1391, height: 779 },
      tabs: [
        { id: "tab_1", url: "https://a.com", pinned: true, grupo: "azul", muted: false, privada: false },
        { id: "tab_2", url: "https://b.com", privada: true },
      ],
      activeId: "tab_1",
    },
    {
      bounds: { x: 40, y: 60, width: 1089, height: 620 },
      tabs: [{ id: "tab_3", url: "https://c.com", pinned: false, grupo: null, muted: true, privada: false }],
      activeId: "tab_3",
    },
  ];
  const resultado = serializarVentanas(ventanas);
  assert.equal(resultado.version, 2);
  assert.equal(resultado.windows.length, 2);
  assert.deepEqual(resultado.windows[0].bounds, { x: 10, y: 20, width: 1391, height: 779 });
  assert.equal(resultado.windows[0].tabs.length, 1); // omite incógnito
  assert.equal(resultado.windows[0].activeIndex, 0);
  assert.equal(resultado.windows[1].tabs[0].muted, true);
});

test("serializarVentanas conserva bounds null si no son válidos", () => {
  const resultado = serializarVentanas([
    { bounds: { x: "no", width: 0, height: -1 }, tabs: [{ id: "t", url: "https://a.com" }], activeId: "t" },
  ]);
  assert.equal(resultado.windows[0].bounds, null);
});

test("normalizarVentanas lee el formato multi-ventana", () => {
  const datos = {
    version: 2,
    windows: [
      { bounds: { x: 1, y: 2, width: 1000, height: 700 }, tabs: [{ url: "https://a.com", pinned: true }], activeIndex: 0 },
      { bounds: null, tabs: [{ url: "https://b.com" }], activeIndex: 0 },
    ],
  };
  const resultado = normalizarVentanas(datos);
  assert.equal(resultado.length, 2);
  assert.deepEqual(resultado[0].bounds, { x: 1, y: 2, width: 1000, height: 700 });
  assert.equal(resultado[0].tabs[0].pinned, true);
  assert.equal(resultado[1].bounds, null);
});

test("normalizarVentanas acepta el legado de una sola ventana", () => {
  const resultado = normalizarVentanas({ tabs: [{ url: "https://a.com" }], activeIndex: 0 });
  assert.equal(resultado.length, 1);
  assert.equal(resultado[0].bounds, null);
  assert.equal(resultado[0].tabs.length, 1);
});

test("normalizarVentanas devuelve null ante documentos no usables", () => {
  assert.equal(normalizarVentanas(null), null);
  assert.equal(normalizarVentanas({}), null);
  assert.equal(normalizarVentanas({ windows: "no" }), null);
  assert.equal(normalizarVentanas({ windows: [] }), null);
});
