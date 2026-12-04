"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { PermissionsStore, normalizarOrigen, nombrePermiso } = require("./permissions-store");

function temporal() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-perm-"));
  return path.join(dir, "permissions.json");
}

test("normalizarOrigen solo acepta http(s)", () => {
  assert.equal(normalizarOrigen("https://example.com/path"), "https://example.com");
  assert.equal(normalizarOrigen("http://example.com:8080/x"), "http://example.com:8080");
  assert.equal(normalizarOrigen("file:///etc/passwd"), null);
  assert.equal(normalizarOrigen("chrome://settings"), null);
  assert.equal(normalizarOrigen("no-es-url"), null);
});

test("sin decisión devuelve null (fail-closed, pregunta)", () => {
  const store = new PermissionsStore(temporal());
  assert.equal(store.decision("https://example.com", "geolocation"), null);
});

test("registra, persiste y recarga la decisión por origen", () => {
  const file = temporal();
  const store = new PermissionsStore(file);
  assert.equal(store.registrar("https://example.com", "media", true), true);
  assert.equal(store.decision("https://example.com", "media"), true);

  const recargado = new PermissionsStore(file);
  assert.equal(recargado.decision("https://example.com", "media"), true);
  assert.equal(recargado.decision("https://otro.com", "media"), null);
});

test("un permiso no contaminado por el origen ni por otro permiso", () => {
  const store = new PermissionsStore(temporal());
  store.registrar("https://a.com", "geolocation", false);
  store.registrar("https://a.com", "notifications", true);
  assert.equal(store.decision("https://a.com", "geolocation"), false);
  assert.equal(store.decision("https://a.com", "notifications"), true);
  assert.equal(store.decision("https://b.com", "geolocation"), null);
});

test("revoca por permiso y por origen", () => {
  const store = new PermissionsStore(temporal());
  store.registrar("https://a.com", "media", true);
  store.registrar("https://a.com", "notifications", true);
  assert.equal(store.revocar("https://a.com", "media"), true);
  assert.equal(store.decision("https://a.com", "media"), null);
  assert.equal(store.decision("https://a.com", "notifications"), true);
  assert.equal(store.revocarOrigen("https://a.com"), true);
  assert.equal(store.decision("https://a.com", "notifications"), null);
});

test("listar agrupa por origen con nombre legible", () => {
  const store = new PermissionsStore(temporal());
  store.registrar("https://a.com", "geolocation", true);
  store.registrar("https://a.com", "media", false);
  const lista = store.listar();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].origin, "https://a.com");
  const porId = Object.fromEntries(lista[0].permisos.map((p) => [p.id, p]));
  assert.equal(porId.geolocation.permitido, true);
  assert.equal(porId.geolocation.nombre, nombrePermiso("geolocation"));
  assert.equal(porId.media.permitido, false);
});

test("un archivo corrupto se aparta y arranca vacío", () => {
  const file = temporal();
  fs.writeFileSync(file, "{no es json", "utf8");
  const store = new PermissionsStore(file);
  assert.equal(store.listar().length, 0);
});
