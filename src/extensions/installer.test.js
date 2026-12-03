"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ExtensionStore } = require("./store");
const { ExtensionInstaller, ExtensionError, idParaManifest } = require("./installer");
const { crearZip } = require("../../test/zip-builder");

function base() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "barry-ext-install-"));
  const filesRoot = path.join(root, "userData", "extensions");
  const store = new ExtensionStore(path.join(root, "userData", "extensions.json"));
  return { root, filesRoot, store, installer: new ExtensionInstaller({ filesRoot, store }) };
}

function crearFuente(root, { manifestExtra = {}, contenido = "console.log('demo');" } = {}) {
  const origen = path.join(root, `fuente-${Math.random().toString(16).slice(2)}`);
  fs.mkdirSync(origen, { recursive: true });
  fs.writeFileSync(
    path.join(origen, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Demo local",
      version: "1.0.0",
      description: "Prueba",
      permissions: ["storage"],
      content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
      ...manifestExtra,
    }),
  );
  fs.writeFileSync(path.join(origen, "content.js"), contenido);
  return origen;
}

function zipDeFuente(origen, prefijo = "") {
  return crearZip([
    { nombre: `${prefijo}manifest.json`, datos: fs.readFileSync(path.join(origen, "manifest.json")) },
    { nombre: `${prefijo}content.js`, datos: fs.readFileSync(path.join(origen, "content.js")) },
  ]);
}

test("instala desde carpeta, copia archivos y persiste metadatos", () => {
  const { root, filesRoot, store, installer } = base();
  const registro = installer.instalarDesdeCarpeta(crearFuente(root));
  assert.equal(registro.source, "folder");
  assert.equal(registro.enabled, true);
  assert.equal(store.list().length, 1);
  assert.equal(fs.readFileSync(path.join(filesRoot, registro.id, "content.js"), "utf8"), "console.log('demo');");
  assert.equal(installer.leerArchivo(registro.id, "content.js"), "console.log('demo');");
  assert.equal(registro.id, idParaManifest({ name: "Demo local" }));
});

test("reinstalar actualiza archivos/version y conserva enabled", () => {
  const { root, store, installer } = base();
  const origen = crearFuente(root);
  const primero = installer.instalarDesdeCarpeta(origen);
  store.setEnabled(primero.id, false);
  fs.writeFileSync(
    path.join(origen, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Demo local",
      version: "1.1.0",
      description: "Prueba actualizada",
      permissions: ["storage"],
      content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
    }),
  );
  fs.writeFileSync(path.join(origen, "content.js"), "console.log('v2');");
  const segundo = installer.instalarDesdeCarpeta(origen);
  assert.equal(segundo.id, primero.id);
  assert.equal(segundo.enabled, false);
  assert.equal(segundo.version, "1.1.0");
  assert.equal(store.list().length, 1);
  assert.equal(installer.leerArchivo(segundo.id, "content.js"), "console.log('v2');");
});

test("rechaza archivo declarado que no existe", () => {
  const { root, installer } = base();
  const origen = crearFuente(root, { manifestExtra: { content_scripts: [{ matches: ["https://example.com/*"], js: ["missing.js"] }] } });
  assert.throws(
    () => installer.instalarDesdeCarpeta(origen),
    (error) => error instanceof ExtensionError && error.codigo === "archivo_faltante",
  );
});

test("rechaza archivos sensibles, symlinks y carpetas prohibidas", () => {
  const { root, installer } = base();
  const conEnv = crearFuente(root);
  fs.writeFileSync(path.join(conEnv, ".env"), "SECRETO=1");
  assert.throws(() => installer.instalarDesdeCarpeta(conEnv), (e) => e instanceof ExtensionError && e.codigo === "archivo_sensible");
  const conSymlink = crearFuente(root);
  fs.symlinkSync(path.join(conSymlink, "content.js"), path.join(conSymlink, "link.js"));
  assert.throws(() => installer.instalarDesdeCarpeta(conSymlink), (e) => e instanceof ExtensionError && e.codigo === "symlink_no_permitido");
  const conGit = crearFuente(root);
  fs.mkdirSync(path.join(conGit, ".git"), { recursive: true });
  fs.writeFileSync(path.join(conGit, ".git", "config"), "x");
  assert.throws(() => installer.instalarDesdeCarpeta(conGit), (e) => e instanceof ExtensionError && e.codigo === "carpeta_no_permitida");
});

test("aplica límites de tamaño y rechaza origen gestionado", () => {
  const { root, filesRoot, store, installer } = base();
  const limitado = new ExtensionInstaller({ filesRoot, store, limites: { maxTotalBytes: 200 } });
  assert.throws(
    () => limitado.instalarDesdeCarpeta(crearFuente(root, { contenido: "x".repeat(500) })),
    (e) => e instanceof ExtensionError && (e.codigo === "total_grande" || e.codigo === "archivo_grande"),
  );
  const registro = installer.instalarDesdeCarpeta(crearFuente(root));
  assert.throws(
    () => installer.instalarDesdeCarpeta(path.join(filesRoot, registro.id)),
    (e) => e instanceof ExtensionError && e.codigo === "origen_gestionado",
  );
});

test("instala desde ZIP y desde ZIP con carpeta raíz", () => {
  const { root, installer } = base();
  const origen = crearFuente(root);
  const registro = installer.instalarDesdeZip(zipDeFuente(origen));
  assert.equal(registro.source, "zip");
  assert.equal(installer.leerArchivo(registro.id, "content.js"), "console.log('demo');");
  const otro = crearFuente(root, { manifestExtra: { name: "Demo con raíz" } });
  assert.equal(installer.instalarDesdeZip(zipDeFuente(otro, "paquete/")).name, "Demo con raíz");
});

test("rechaza ZIP con traversal, archivo faltante o archivo sensible", () => {
  const { root, installer } = base();
  const origen = crearFuente(root);
  const manifest = fs.readFileSync(path.join(origen, "manifest.json"));
  assert.throws(
    () => installer.instalarDesdeZip(crearZip([{ nombre: "manifest.json", datos: manifest }, { nombre: "../evil.js", datos: "x" }, { nombre: "content.js", datos: "x" }])),
    (e) => e instanceof ExtensionError && e.codigo === "zip_traversal",
  );
  assert.throws(
    () => installer.instalarDesdeZip(crearZip([{ nombre: "manifest.json", datos: manifest }])),
    (e) => e instanceof ExtensionError && e.codigo === "archivo_faltante",
  );
  assert.throws(
    () => installer.instalarDesdeZip(crearZip([{ nombre: "manifest.json", datos: manifest }, { nombre: "content.js", datos: "x" }, { nombre: ".env", datos: "SECRETO=1" }])),
    (e) => e instanceof ExtensionError && e.codigo === "archivo_sensible",
  );
});

test("desinstala archivos y metadatos", () => {
  const { root, filesRoot, store, installer } = base();
  const registro = installer.instalarDesdeCarpeta(crearFuente(root));
  assert.equal(fs.existsSync(path.join(filesRoot, registro.id)), true);
  assert.equal(installer.desinstalar(registro.id).ok, true);
  assert.equal(fs.existsSync(path.join(filesRoot, registro.id)), false);
  assert.equal(store.list().length, 0);
  assert.throws(() => installer.desinstalar(registro.id), (e) => e instanceof ExtensionError && e.codigo === "extension_inexistente");
});

test("leerArchivo rechaza traversal y archivos fuera de la extensión", () => {
  const { root, installer } = base();
  const registro = installer.instalarDesdeCarpeta(crearFuente(root));
  assert.throws(() => installer.leerArchivo(registro.id, "../extensions.json"), (e) => e instanceof ExtensionError);
  assert.throws(() => installer.leerArchivo(registro.id, "no-existe.js"), (e) => e instanceof ExtensionError && e.codigo === "archivo_faltante");
});
