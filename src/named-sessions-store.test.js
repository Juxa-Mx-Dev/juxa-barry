"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { NamedSessionsStore, nombreValido } = require("./named-sessions-store");

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-sessions-"));
  return path.join(dir, "named-sessions.json");
}

const tabsDeEjemplo = [
  { id: "1", url: "https://barry.juxa.io/search/", pinned: false, grupo: null, muted: false },
  { id: "2", url: "https://github.com", pinned: true, grupo: "azul", muted: false },
];

test("guardar, listar, cargar y eliminar sesiones con nombre", () => {
  const f = tmpFile();
  const store = new NamedSessionsStore(f);

  assert.equal(nombreValido("   "), null);
  assert.equal(nombreValido("Trabajo"), "Trabajo");

  const guardada = store.guardarSesion("Trabajo", tabsDeEjemplo, "1");
  assert.ok(guardada);
  assert.equal(guardada.tabs.length, 2);
  assert.equal(guardada.tabs[1].pinned, true);
  assert.equal(guardada.activeIndex, 0);

  const lista = store.list();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].name, "Trabajo");

  const cargada = store.cargarSesion("Trabajo");
  assert.equal(cargada.tabs.length, 2);
  assert.equal(cargada.tabs[0].url, "https://barry.juxa.io/search/");

  assert.equal(store.cargarSesion("no-existe"), null);
  assert.equal(store.eliminar("Trabajo"), true);
  assert.equal(store.list().length, 0);
});

test("upsert por nombre (no duplica)", () => {
  const f = tmpFile();
  const store = new NamedSessionsStore(f);
  store.guardarSesion("X", tabsDeEjemplo, "1");
  store.guardarSesion("X", [tabsDeEjemplo[0]], "1");
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].tabs.length, 1);
});

test("persiste entre instancias", () => {
  const f = tmpFile();
  const a = new NamedSessionsStore(f);
  a.guardarSesion("Personal", tabsDeEjemplo, "2");
  const b = new NamedSessionsStore(f);
  assert.equal(b.list().length, 1);
  assert.equal(b.cargarSesion("Personal").activeIndex, 1);
});
