"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { BookmarksStore } = require("./bookmarks-store");

function archivo() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "barry-bookmarks-")), "bookmarks.json");
}

test("toggle agrega y quita, y persiste", () => {
  const file = archivo();
  const store = new BookmarksStore(file);
  const alta = store.toggle({ url: "https://juxa.io/", title: "JUXA" });
  assert.deepEqual(alta, { active: true, changed: true });
  assert.equal(store.has("https://juxa.io/"), true);
  assert.equal(store.list().length, 1);
  const baja = store.toggle({ url: "https://juxa.io/", title: "JUXA" });
  assert.deepEqual(baja, { active: false, changed: true });
  assert.equal(store.list().length, 0);
});

test("recarga favoritos y conserva el más reciente primero", () => {
  const file = archivo();
  const store = new BookmarksStore(file);
  store.toggle({ url: "https://a.example/", title: "A" });
  store.toggle({ url: "https://b.example/", title: "B" });
  const recargado = new BookmarksStore(file);
  assert.deepEqual(recargado.list().map((e) => e.url), ["https://b.example/", "https://a.example/"]);
});

test("busca por título/URL y permite remove", () => {
  const store = new BookmarksStore(archivo());
  store.toggle({ url: "https://docs.juxa.io/ley", title: "Contrato" });
  store.toggle({ url: "https://example.com/", title: "Ejemplo" });
  assert.equal(store.list({ query: "contrato" }).length, 1);
  assert.equal(store.list({ query: "docs.juxa" }).length, 1);
  assert.equal(store.remove("https://example.com/"), true);
  assert.equal(store.list().length, 1);
});

test("ignora file/about y URLs no http", () => {
  const store = new BookmarksStore(archivo());
  assert.equal(store.toggle({ url: "file:///tmp/start.html" }).changed, false);
  assert.equal(store.toggle({ url: "about:blank" }).changed, false);
  assert.equal(store.list().length, 0);
});

test("un archivo corrupto se aparta y arranca vacío", () => {
  const file = archivo();
  fs.writeFileSync(file, "{ roto");
  const store = new BookmarksStore(file);
  assert.equal(store.list().length, 0);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-")).length, 1);
});
