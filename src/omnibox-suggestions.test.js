"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { construirSugerencias, LIMITE_POR_DEFECTO } = require("./omnibox-suggestions");

const FAVORITOS = [
  { url: "https://juxa.io/", title: "JUXA" },
  { url: "https://docs.juxa.io/ley", title: "Contrato de arrendamiento" },
];
const HISTORIAL = [
  { url: "https://juxa.io/", title: "JUXA repetido" },
  { url: "https://example.com/noticias", title: "Noticias de hoy" },
  { url: "https://ejemplo.mx/contrato", title: "Modelo de contrato" },
];

test("con consulta agrega la fila Buscar y filtra por título/URL", () => {
  const { search, items } = construirSugerencias({
    query: "contrato",
    favoritos: FAVORITOS,
    historial: HISTORIAL,
  });
  assert.deepEqual(search, { tipo: "buscar", consulta: "contrato" });
  assert.deepEqual(items.map((i) => i.url), [
    "https://docs.juxa.io/ley",
    "https://ejemplo.mx/contrato",
  ]);
  assert.equal(items[0].tipo, "favorito");
  assert.equal(items[1].tipo, "historial");
});

test("favoritos primero y sin duplicar URLs del historial", () => {
  const { items } = construirSugerencias({ query: "", favoritos: FAVORITOS, historial: HISTORIAL });
  assert.deepEqual(items.map((i) => i.url), [
    "https://juxa.io/",
    "https://docs.juxa.io/ley",
    "https://example.com/noticias",
    "https://ejemplo.mx/contrato",
  ]);
  assert.equal(items[0].tipo, "favorito");
  assert.equal(items[0].title, "JUXA");
});

test("sin consulta no hay fila Buscar y muestra acceso rápido", () => {
  const { search, items } = construirSugerencias({ favoritos: FAVORITOS, historial: HISTORIAL });
  assert.equal(search, null);
  assert.ok(items.length > 0);
});

test("respeta el límite de sugerencias", () => {
  const { items } = construirSugerencias({
    favoritos: FAVORITOS,
    historial: HISTORIAL,
    limit: 2,
  });
  assert.equal(items.length, 2);
  assert.equal(LIMITE_POR_DEFECTO, 6);
});

test("ignora URLs no http(s) y datos inválidos", () => {
  const { items } = construirSugerencias({
    favoritos: [{ url: "file:///tmp/start.html", title: "local" }, null, { title: "sin url" }],
    historial: [{ url: "about:blank", title: "blank" }, { url: "https://ok.example/", title: "OK" }],
  });
  assert.deepEqual(items.map((i) => i.url), ["https://ok.example/"]);
});

test("el filtro es insensible a mayúsculas y busca en la URL", () => {
  const { items } = construirSugerencias({
    query: "DOCS.JUXA",
    favoritos: FAVORITOS,
    historial: HISTORIAL,
  });
  assert.deepEqual(items.map((i) => i.url), ["https://docs.juxa.io/ley"]);
});

test("limpia espacios de la consulta", () => {
  const { search } = construirSugerencias({ query: "  juxa  " });
  assert.deepEqual(search, { tipo: "buscar", consulta: "juxa" });
});
