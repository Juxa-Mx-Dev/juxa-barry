"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ExtensionManager, ExtensionStore } = require("./extension-manager");
const { crearZip } = require("../test/fixtures/crear-zip");

const MANIFEST = {
  manifest_version: 3,
  name: "Demo Extension",
  version: "1.2.0",
  description: "Extensión de prueba.",
  permissions: ["storage"],
  host_permissions: ["https://example.com/*"],
};

class FakeAdapter {
  constructor() {
    this.loaded = new Map();
    this.calls = [];
    this.counter = 0;
    this.failLoad = null;
  }

  async loadExtension(directorio) {
    this.calls.push({ tipo: "load", directorio });
    if (this.failLoad) throw new Error(this.failLoad);
    const manifest = JSON.parse(fs.readFileSync(path.join(directorio, "manifest.json"), "utf8"));
    this.counter += 1;
    const ext = {
      id: `extension${this.counter.toString(16).padStart(24, "0")}`,
      name: manifest.name,
      version: manifest.version,
      path: directorio,
      manifest,
    };
    this.loaded.set(ext.id, ext);
    return ext;
  }

  removeExtension(id) {
    this.calls.push({ tipo: "remove", id });
    this.loaded.delete(id);
  }

  getAllExtensions() {
    return [...this.loaded.values()];
  }
}

function crearEntorno(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "barry-ext-manager-"));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const rootDir = path.join(base, "extensions");
  const store = new ExtensionStore(path.join(base, "extensions.json"));
  const adapter = new FakeAdapter();
  const manager = new ExtensionManager({ rootDir, store, adapter });
  return { base, rootDir, store, adapter, manager };
}

function crearFuente(base, manifest = MANIFEST) {
  const fuente = path.join(base, "origen");
  fs.mkdirSync(fuente, { recursive: true });
  fs.writeFileSync(path.join(fuente, "manifest.json"), JSON.stringify(manifest), "utf8");
  fs.writeFileSync(path.join(fuente, "content.js"), "console.log('hola')", "utf8");
  return fuente;
}

test("instala desde carpeta, valida y carga con el adapter real inyectado", async (t) => {
  const { base, rootDir, store, adapter, manager } = crearEntorno(t);
  const fuente = crearFuente(base);

  const resultado = await manager.installFromDirectory(fuente);
  assert.equal(resultado.ok, true, resultado.detail);
  assert.equal(resultado.extension.status, "active");
  assert.equal(resultado.extension.name, "Demo Extension");
  assert.deepEqual(resultado.extension.permissions, ["storage"]);
  assert.equal(adapter.loaded.size, 1);
  assert.equal(store.list().length, 1);
  assert.equal(fs.existsSync(store.filePath), true);

  const destino = path.join(rootDir, store.list()[0].dirName);
  assert.equal(fs.existsSync(path.join(destino, "content.js")), true);
  assert.equal(fs.existsSync(path.join(fuente, "content.js")), true); // copia, no mueve

  const listado = manager.list();
  assert.equal(listado.ok, true);
  assert.equal(listado.empty, false);
  assert.equal(listado.active, 1);
  assert.equal(listado.extensions[0].managed, true);
});

test("un manifest inválido no copia ni carga nada", async (t) => {
  const { base, rootDir, store, adapter, manager } = crearEntorno(t);
  const fuente = crearFuente(base, { ...MANIFEST, version: "no-es-version" });

  const resultado = await manager.installFromDirectory(fuente);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, "manifest_invalido");
  assert.ok(resultado.errors.includes("version_invalida"));
  assert.equal(adapter.calls.length, 0);
  assert.equal(store.list().length, 0);
  assert.equal(fs.existsSync(rootDir) ? fs.readdirSync(rootDir).length : 0, 0);
});

test("no duplica una extensión con el mismo nombre y versión", async (t) => {
  const { base, store, adapter, manager } = crearEntorno(t);
  const fuente = crearFuente(base);
  const primera = await manager.installFromDirectory(fuente);
  assert.equal(primera.ok, true);
  const segunda = await manager.installFromDirectory(fuente);
  assert.equal(segunda.ok, false);
  assert.equal(segunda.error, "ya_instalada");
  assert.match(segunda.detail, /ya está instalada/);
  assert.equal(store.list().length, 1);
  assert.equal(adapter.loaded.size, 1);
});

test("instala un ZIP deflate con carpeta contenedora y valida el manifest", async (t) => {
  const { base, adapter, manager } = crearEntorno(t);
  const zip = crearZip([
    { name: "demo/manifest.json", data: JSON.stringify(MANIFEST), deflate: true },
    { name: "demo/content.js", data: "console.log('zip')", deflate: true },
    { name: "__MACOSX/demo/._manifest.json", data: "basura" },
  ]);
  const rutaZip = path.join(base, "demo.zip");
  fs.writeFileSync(rutaZip, zip);

  const resultado = await manager.installFromZip(rutaZip);
  assert.equal(resultado.ok, true, resultado.detail);
  assert.equal(resultado.extension.status, "active");
  assert.equal(adapter.loaded.size, 1);
  const entrada = manager.list().extensions[0];
  assert.equal(entrada.source, "zip");
  assert.equal(entrada.version, "1.2.0");
});

test("un ZIP con manifest inválido no deja restos ni carga", async (t) => {
  const { base, rootDir, adapter, manager } = crearEntorno(t);
  const rutaZip = path.join(base, "roto.zip");
  fs.writeFileSync(
    rutaZip,
    crearZip([{ name: "manifest.json", data: JSON.stringify({ name: "Sin versión" }) }]),
  );
  const resultado = await manager.installFromZip(rutaZip);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, "manifest_invalido");
  assert.equal(adapter.calls.length, 0);
  assert.deepEqual(fs.existsSync(rootDir) ? fs.readdirSync(rootDir) : [], []);
});

test("desactivar descarga, activar vuelve a cargar y eliminar borra carpeta/estado", async (t) => {
  const { base, rootDir, store, adapter, manager } = crearEntorno(t);
  await manager.installFromDirectory(crearFuente(base));
  const clave = store.list()[0].key;
  const dirName = store.list()[0].dirName;

  const desactivada = await manager.setEnabled(clave, false);
  assert.equal(desactivada.ok, true);
  assert.equal(desactivada.extension.status, "disabled");
  assert.equal(adapter.loaded.size, 0);
  assert.deepEqual(
    adapter.calls.filter((llamada) => llamada.tipo === "remove").length,
    1,
  );

  const activada = await manager.setEnabled(clave, true);
  assert.equal(activada.ok, true);
  assert.equal(activada.extension.status, "active");
  assert.equal(adapter.loaded.size, 1);

  const eliminada = await manager.remove(clave);
  assert.equal(eliminada.ok, true);
  assert.equal(adapter.loaded.size, 0);
  assert.equal(store.list().length, 0);
  assert.equal(fs.existsSync(path.join(rootDir, dirName)), false);
  assert.equal(manager.list().empty, true);
});

test("si Chromium rechaza la carga, el estado queda en error honesto y se puede reintentar", async (t) => {
  const { base, store, adapter, manager } = crearEntorno(t);
  adapter.failLoad = "Manifest file is invalid.";
  const resultado = await manager.installFromDirectory(crearFuente(base));
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, "no_se_pudo_cargar");
  assert.match(resultado.detail, /Manifest file is invalid/);

  const entrada = manager.list().extensions[0];
  assert.equal(entrada.status, "error");
  assert.match(entrada.error, /Manifest file is invalid/);
  assert.equal(entrada.loaded, false);

  adapter.failLoad = null;
  const reintento = await manager.setEnabled(entrada.key, true);
  assert.equal(reintento.ok, true);
  assert.equal(manager.list().extensions[0].status, "active");
  assert.equal(store.list()[0].lastError, null);
});

test("loadAllEnabled respeta desactivadas, reintenta activas y reporta directorio faltante", async (t) => {
  const { base, rootDir, store, adapter, manager } = crearEntorno(t);
  await manager.installFromDirectory(crearFuente(base));
  const activa = store.list()[0];
  await manager.setEnabled(activa.key, false);

  // Segunda entrada activa cuyo directorio desaparece.
  const fuente2 = path.join(base, "origen2");
  fs.mkdirSync(fuente2, { recursive: true });
  fs.writeFileSync(
    path.join(fuente2, "manifest.json"),
    JSON.stringify({ ...MANIFEST, name: "Otra", version: "2.0.0" }),
    "utf8",
  );
  await manager.installFromDirectory(fuente2);
  const segunda = store.list().find((entrada) => entrada.key !== activa.key);
  fs.rmSync(path.join(rootDir, segunda.dirName), { recursive: true, force: true });

  adapter.loaded.clear();
  const listado = await manager.loadAllEnabled();
  assert.equal(store.list().find((entrada) => entrada.key === activa.key).enabled, false);
  assert.equal(adapter.loaded.size, 0);
  assert.equal(listado.extensions.find((entrada) => entrada.key === segunda.key).status, "error");
  assert.match(
    listado.extensions.find((entrada) => entrada.key === segunda.key).error,
    /directorio_no_encontrado/,
  );
});

test("lista extensiones externas cargadas fuera del manager sin fingir que son gestionadas", async (t) => {
  const { adapter, manager } = crearEntorno(t);
  adapter.loaded.set("externaid", {
    id: "externaid",
    name: "Externa",
    version: "9.9.9",
    path: "/tmp/externa",
    manifest: { manifest_version: 3, name: "Externa", version: "9.9.9" },
  });
  const listado = manager.list();
  assert.equal(listado.empty, false);
  assert.equal(listado.extensions[0].status, "external");
  assert.equal(listado.extensions[0].managed, false);
  assert.equal(listado.extensions[0].name, "Externa");
});

test("rechaza credenciales del desarrollador en carpeta o ZIP", async (t) => {
  const { base, store, adapter, manager } = crearEntorno(t);
  const fuente = crearFuente(base);
  fs.writeFileSync(path.join(fuente, ".env"), "SECRETO=1", "utf8");
  const carpeta = await manager.installFromDirectory(fuente);
  assert.equal(carpeta.ok, false);
  assert.equal(carpeta.error, "instalacion_fallida");
  assert.match(carpeta.detail, /extension_archivo_sensible/);
  assert.equal(store.list().length, 0);
  assert.equal(adapter.calls.length, 0);

  const ruta = path.join(base, "secreto.zip");
  fs.writeFileSync(
    ruta,
    crearZip([
      { name: "manifest.json", data: JSON.stringify(MANIFEST) },
      { name: ".env", data: "SECRETO=1" },
    ]),
  );
  const zip = await manager.installFromZip(ruta);
  assert.equal(zip.ok, false);
  assert.equal(zip.error, "instalacion_fallida");
  assert.match(zip.detail, /zip_archivo_sensible/);
});

test("rechaza instalar desde dentro de la carpeta gestionada y ZIP con traversal", async (t) => {
  const { base, manager } = crearEntorno(t);
  const fuente = crearFuente(base);
  const primero = await manager.installFromDirectory(fuente);
  assert.equal(primero.ok, true);
  const gestionada = path.join(base, "extensions", manager.list().extensions[0].dirName);
  const repetida = await manager.installFromDirectory(gestionada);
  assert.equal(repetida.error, "origen_ya_gestionado");

  const zip = crearZip([{ name: "../evil.js", data: "x" }]);
  const ruta = path.join(base, "evil.zip");
  fs.writeFileSync(ruta, zip);
  const resultado = await manager.installFromZip(ruta);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.error, "zip_invalido");
  assert.match(resultado.detail, /zip_ruta_insegura/);
});
