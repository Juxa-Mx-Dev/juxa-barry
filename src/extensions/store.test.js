"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ExtensionStore, VERSION_ARCHIVO } = require("./store");

function archivo() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "barry-ext-store-")), "extensions.json");
}

function registro(extra = {}) {
  return {
    id: "ext_demo-12345678",
    name: "Demo",
    version: "1.0.0",
    description: "Demo local",
    permissions: ["storage"],
    contentScripts: [
      { matches: ["https://example.com/*"], js: ["content.js"], css: [], runAt: "document_idle", allFrames: false, world: "ISOLATED" },
    ],
    action: null,
    enabled: true,
    source: "folder",
    installedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

test("instala, lista y recarga desde disco", () => {
  const file = archivo();
  const store = new ExtensionStore(file, { now: () => "2026-02-01T00:00:00.000Z" });
  store.install(registro());
  assert.equal(store.list().length, 1);
  const recargado = new ExtensionStore(file);
  assert.equal(recargado.list().length, 1);
  assert.equal(recargado.get("ext_demo-12345678").name, "Demo");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).version, VERSION_ARCHIVO);
});

test("activa/desactiva y desinstala", () => {
  const store = new ExtensionStore(archivo());
  store.install(registro());
  assert.equal(store.setEnabled("ext_demo-12345678", false), true);
  assert.equal(store.get("ext_demo-12345678").enabled, false);
  assert.equal(store.setEnabled("ext_inexistente-00000000", true), false);
  assert.equal(store.remove("ext_demo-12345678").id, "ext_demo-12345678");
  assert.equal(store.list().length, 0);
  assert.equal(store.remove("ext_demo-12345678"), null);
});

test("reinstalar conserva enabled e installedAt y actualiza version", () => {
  let ahora = "2026-01-01T00:00:00.000Z";
  const store = new ExtensionStore(archivo(), { now: () => ahora });
  store.install(registro());
  store.setEnabled("ext_demo-12345678", false);
  ahora = "2026-03-01T00:00:00.000Z";
  const actualizado = store.install(registro({ version: "1.1.0" }));
  assert.equal(actualizado.enabled, false);
  assert.equal(actualizado.installedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(actualizado.updatedAt, "2026-03-01T00:00:00.000Z");
  assert.equal(store.list().length, 1);
});

test("persiste el modo desarrollador", () => {
  const file = archivo();
  const store = new ExtensionStore(file);
  assert.equal(store.developerMode(), false);
  assert.equal(store.setDeveloperMode(true), true);
  assert.equal(new ExtensionStore(file).developerMode(), true);
});

test("un archivo corrupto se aparta y arranca vacío", () => {
  const file = archivo();
  fs.writeFileSync(file, "no-json");
  const store = new ExtensionStore(file);
  assert.equal(store.list().length, 0);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-")).length, 1);
});

test("un registro inválido no se instala y se descarta al cargar", () => {
  const store = new ExtensionStore(archivo());
  assert.throws(() => store.install({ ...registro(), id: "malo" }), /registro_de_extension_invalido/);
  assert.throws(() => store.install({ ...registro(), contentScripts: [] }), /registro_de_extension_invalido/);
  const file = archivo();
  fs.writeFileSync(
    file,
    JSON.stringify({ version: 1, developerMode: true, extensions: [registro(), { ...registro({ id: "otro" }) }, { id: "roto" }] }),
  );
  const recargado = new ExtensionStore(file);
  assert.equal(recargado.list().length, 1);
  assert.equal(recargado.developerMode(), true);
});

test("la lista está ordenada por nombre y es una copia", () => {
  const store = new ExtensionStore(archivo());
  store.install(registro({ id: "ext_zeta-11111111", name: "Zeta" }));
  store.install(registro({ id: "ext_alfa-22222222", name: "Alfa" }));
  const lista = store.list();
  assert.deepEqual(lista.map((e) => e.name), ["Alfa", "Zeta"]);
  lista[0].name = "Mutado";
  assert.equal(store.list()[0].name, "Alfa");
});
