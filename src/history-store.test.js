"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { HistoryStore } = require("./history-store");

function archivoTemporal() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-history-"));
  return path.join(dir, "history.json");
}

test("persiste y recarga el historial", () => {
  const file = archivoTemporal();
  const store = new HistoryStore(file);
  store.add({ url: "https://juxa.io/", title: "JUXA" });
  store.add({ url: "https://example.com/", title: "Ejemplo" });
  assert.equal(store.list().length, 2);
  const recargado = new HistoryStore(file);
  assert.deepEqual(recargado.list().map((e) => e.url), ["https://example.com/", "https://juxa.io/"]);
});

test("deduplica por URL y la visita reciente sube al frente", () => {
  const store = new HistoryStore(archivoTemporal());
  store.add({ url: "https://a.example/", title: "A" });
  store.add({ url: "https://b.example/", title: "B" });
  store.add({ url: "https://a.example/", title: "A nueva" });
  const lista = store.list();
  assert.equal(lista.length, 2);
  assert.equal(lista[0].url, "https://a.example/");
  assert.equal(lista[0].title, "A nueva");
});

test("busca por título y URL", () => {
  const store = new HistoryStore(archivoTemporal());
  store.add({ url: "https://docs.juxa.io/ley", title: "Contrato de arrendamiento" });
  store.add({ url: "https://example.com/", title: "Ejemplo" });
  assert.equal(store.list({ query: "arrendamiento" }).length, 1);
  assert.equal(store.list({ query: "docs.juxa" }).length, 1);
  assert.equal(store.list({ query: "nada" }).length, 0);
});

test("respeta el tope configurado", () => {
  const store = new HistoryStore(archivoTemporal(), { limite: 3 });
  for (let i = 0; i < 5; i += 1) store.add({ url: `https://example.com/${i}`, title: String(i) });
  assert.equal(store.list().length, 3);
  assert.equal(store.list()[0].url, "https://example.com/4");
});

test("clear borra y persiste el vacío", () => {
  const file = archivoTemporal();
  const store = new HistoryStore(file);
  store.add({ url: "https://juxa.io/", title: "JUXA" });
  store.clear();
  assert.equal(store.list().length, 0);
  assert.equal(new HistoryStore(file).list().length, 0);
});

test("ignora file/about y URLs no http", () => {
  const store = new HistoryStore(archivoTemporal());
  assert.equal(store.add({ url: "file:///tmp/start.html", title: "start" }), false);
  assert.equal(store.add({ url: "about:blank", title: "blank" }), false);
  assert.equal(store.add({ url: "javascript:alert(1)", title: "x" }), false);
  assert.equal(store.list().length, 0);
});

test("actualiza el título de una entrada existente", () => {
  const store = new HistoryStore(archivoTemporal());
  store.add({ url: "https://juxa.io/", title: "Cargando" });
  assert.equal(store.updateTitle("https://juxa.io/", "JUXA — plataforma legal"), true);
  assert.equal(store.list()[0].title, "JUXA — plataforma legal");
});

test("un archivo corrupto se aparta y se arranca vacío", () => {
  const file = archivoTemporal();
  fs.writeFileSync(file, "{ esto no es json");
  const store = new HistoryStore(file);
  assert.equal(store.list().length, 0);
  const apartados = fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-"));
  assert.equal(apartados.length, 1);
});
