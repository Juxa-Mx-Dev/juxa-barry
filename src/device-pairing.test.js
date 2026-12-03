"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DevicePairingStore, idValido } = require("./device-pairing");

function archivo() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "barry-device-")), "device-pairing.json");
}

test("genera un device_id persistente y lo recarga igual", () => {
  const file = archivo();
  const store = new DevicePairingStore(file);
  const id = store.id();
  assert.equal(idValido(id), true);
  assert.match(id, /^barry-dev-[a-z0-9]+$/);
  const recargado = new DevicePairingStore(file);
  assert.equal(recargado.id(), id);
  assert.deepEqual(recargado.info().deviceId, id);
});

test("el archivo no contiene secretos ni tokens", () => {
  const file = archivo();
  new DevicePairingStore(file);
  const crudo = fs.readFileSync(file, "utf8");
  const contenido = crudo.toLowerCase();
  assert.ok(!contenido.includes("secret"));
  assert.ok(!contenido.includes("token"));
  assert.ok(!contenido.includes("password"));
  const data = JSON.parse(crudo);
  assert.deepEqual(Object.keys(data).sort(), ["createdAt", "deviceId", "version"]);
});

test("el texto para copiar es exactamente el id", () => {
  const store = new DevicePairingStore(archivo(), { idFactory: () => "barry-dev-test1234" });
  assert.equal(store.text(), "barry-dev-test1234");
  assert.equal(store.info().deviceId, "barry-dev-test1234");
});

test("un archivo corrupto se aparta y se genera una identidad nueva", () => {
  const file = archivo();
  fs.writeFileSync(file, "no-json");
  const store = new DevicePairingStore(file);
  assert.equal(idValido(store.id()), true);
  const apartados = fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-"));
  assert.equal(apartados.length, 1);
});

test("un id inválido del archivo no se reutiliza", () => {
  const file = archivo();
  fs.writeFileSync(file, JSON.stringify({ deviceId: "x", createdAt: new Date().toISOString() }));
  const store = new DevicePairingStore(file);
  assert.equal(store.id() === "x", false);
  assert.equal(idValido(store.id()), true);
});

test("un idFactory inválido cae a un id generado válido", () => {
  const store = new DevicePairingStore(archivo(), { idFactory: () => "x" });
  assert.equal(idValido(store.id()), true);
  assert.match(store.id(), /^barry-dev-/);
});
