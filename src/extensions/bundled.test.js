"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { listarBundled } = require("./bundled");
const { validarManifest } = require("./manifest");

test("listarBundled expone las 5 extensiones básicas con id válido", () => {
  const bundled = listarBundled();
  assert.equal(bundled.length, 5);
  for (const b of bundled) {
    assert.match(b.id, /^ext_[a-z0-9][a-z0-9-]{2,79}$/);
    assert.ok(b.name, "nombre presente");
    assert.ok(b.version, "versión presente");
    assert.ok(b.description, "descripción presente");
    assert.ok(b.slug, "slug presente");
  }
  const slugs = bundled.map((b) => b.slug).sort();
  assert.deepEqual(slugs, ["highlighter", "md-copy", "page-notes", "reading-ruler", "word-count"]);
});

test("cada manifest bundled valida contra el runtime", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  for (const b of listarBundled()) {
    const crudo = JSON.parse(fs.readFileSync(path.join(b.dir, "manifest.json"), "utf8"));
    const resultado = validarManifest(crudo);
    assert.equal(resultado.ok, true, `${b.slug}: ${JSON.stringify(resultado.errores)}`);
    assert.ok(resultado.manifest.contentScripts.length > 0, `${b.slug} declara content scripts`);
  }
});

test("instalarDesdeCarpeta instala una bundled real en un store temporal", () => {
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");
  const { ExtensionInstaller } = require("./installer");
  const { ExtensionStore } = require("./store");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "juxy-bundled-"));
  try {
    const store = new ExtensionStore(path.join(tmp, "extensions.json"));
    const installer = new ExtensionInstaller({ filesRoot: path.join(tmp, "ext"), store });
    const b = listarBundled()[0];
    const registro = installer.instalarDesdeCarpeta(b.dir);
    assert.equal(registro.id, b.id);
    assert.equal(store.get(b.id).name, b.name);
    assert.ok(installer.leerArchivo(b.id, "content.js").length > 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
