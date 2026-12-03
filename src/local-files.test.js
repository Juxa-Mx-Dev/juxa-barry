"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  LocalFilesStore,
  esTextoPorNombre,
  esNombreSensible,
} = require("./local-files");

function tempDir(prefijo = "barry-local-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefijo));
}

function archivoStore() {
  return path.join(tempDir(), "local-files.json");
}

function prepararCarpeta() {
  const raiz = tempDir("barry-carpeta-");
  fs.writeFileSync(path.join(raiz, "nota.md"), "# Nota\nHola Barry", "utf8");
  fs.writeFileSync(path.join(raiz, "app.js"), "console.log('ok');", "utf8");
  fs.writeFileSync(path.join(raiz, "imagen.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(raiz, ".env"), "TOKEN=no-leer", "utf8");
  fs.mkdirSync(path.join(raiz, "sub"));
  fs.writeFileSync(path.join(raiz, "sub", "datos.json"), '{"ok":true}', "utf8");
  return raiz;
}

test("clasifica texto y bloquea nombres sensibles", () => {
  assert.equal(esTextoPorNombre("README"), true);
  assert.equal(esTextoPorNombre("nota.md"), true);
  assert.equal(esTextoPorNombre("foto.png"), false);
  assert.equal(esTextoPorNombre(".env.local"), false);
  assert.equal(esTextoPorNombre("server.pem"), false);
  assert.equal(esNombreSensible("id_ed25519"), true);
});

test("el consentimiento persiste la raíz y deduplica", () => {
  const raiz = prepararCarpeta();
  const store = new LocalFilesStore(archivoStore());
  const conectada = store.grant(raiz, { label: "Notas" });
  assert.equal(conectada.label, "Notas");
  assert.equal(store.listRoots().length, 1);
  const repetida = store.grant(raiz);
  assert.equal(repetida.id, conectada.id);
  assert.equal(store.listRoots().length, 1);

  const recargado = new LocalFilesStore(store.filePath);
  assert.equal(recargado.listRoots()[0].id, conectada.id);
  const json = JSON.parse(fs.readFileSync(store.filePath, "utf8"));
  assert.equal(json.version, 1);
  assert.equal(json.roots[0].path, conectada.path);
});

test("rechaza rutas relativas, inexistentes o que no son carpeta", () => {
  const store = new LocalFilesStore(archivoStore());
  assert.throws(() => store.grant("carpeta-relativa"), /ruta_invalida/);
  assert.throws(() => store.grant(path.join(tempDir(), "no-existe")), /no_existe/);
  const archivo = path.join(tempDir(), "archivo.txt");
  fs.writeFileSync(archivo, "x");
  assert.throws(() => store.grant(archivo), /no_es_carpeta/);
});

test("lista solo texto, acota profundidad y no sigue symlinks", () => {
  const raiz = prepararCarpeta();
  const fuera = path.join(tempDir("barry-fuera-"), "secreto.txt");
  fs.writeFileSync(fuera, "no debe leerse");
  fs.symlinkSync(fuera, path.join(raiz, "enlace.txt"));
  const store = new LocalFilesStore(archivoStore());
  const { id } = store.grant(raiz);

  const listado = store.listFiles(id);
  const rutas = listado.files.map((f) => f.path);
  assert.ok(rutas.includes("nota.md"));
  assert.ok(rutas.includes("app.js"));
  assert.ok(rutas.includes("sub/datos.json"));
  assert.ok(!rutas.includes("imagen.png"));
  assert.ok(!rutas.includes(".env"));
  assert.ok(!rutas.includes("enlace.txt"));
  assert.equal(listado.truncated, false);

  const superficial = store.listFiles(id, { maxDepth: 0 });
  assert.ok(!superficial.files.some((f) => f.path.startsWith("sub/")));
});

test("lee texto acotado, detecta truncado y rechaza binarios", () => {
  const raiz = prepararCarpeta();
  fs.writeFileSync(path.join(raiz, "binario.txt"), Buffer.from([0x61, 0x00, 0x62]));
  const store = new LocalFilesStore(archivoStore());
  const { id } = store.grant(raiz);

  const leido = store.readText(id, "nota.md");
  assert.equal(leido.content, "# Nota\nHola Barry");
  assert.equal(leido.truncated, false);

  const corto = store.readText(id, "nota.md", { maxBytes: 4 });
  assert.equal(corto.content, "# No");
  assert.equal(corto.truncated, true);
  assert.throws(() => store.readText(id, "binario.txt"), /binario/);
  assert.throws(() => store.readText(id, "imagen.png"), /no_texto/);
});

test("no permite escapar de la raíz por traversal ni symlink", () => {
  const raiz = prepararCarpeta();
  const fuera = path.join(tempDir("barry-fuera-"), "secreto.txt");
  fs.writeFileSync(fuera, "no debe leerse");
  fs.symlinkSync(fuera, path.join(raiz, "enlace.txt"));
  const store = new LocalFilesStore(archivoStore());
  const { id } = store.grant(raiz);

  assert.throws(() => store.readText(id, "../secreto.txt"), /ruta_invalida|fuera_de_raiz/);
  assert.throws(() => store.readText(id, "sub/../../secreto.txt"), /ruta_invalida|fuera_de_raiz/);
  assert.throws(() => store.readText(id, "enlace.txt"), /fuera_de_raiz/);
});

test("revocar elimina la raíz y persiste", () => {
  const raiz = prepararCarpeta();
  const store = new LocalFilesStore(archivoStore());
  const { id } = store.grant(raiz);
  assert.equal(store.revoke(id), true);
  assert.equal(store.listRoots().length, 0);
  const recargado = new LocalFilesStore(store.filePath);
  assert.equal(recargado.listRoots().length, 0);
  assert.throws(() => recargado.listFiles(id), /raiz_no_conectada/);
});

test("un archivo corrupto se aparta y arranca sin raíces", () => {
  const file = archivoStore();
  fs.writeFileSync(file, "no-json");
  const store = new LocalFilesStore(file);
  assert.deepEqual(store.listRoots(), []);
  const apartados = fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-"));
  assert.equal(apartados.length, 1);
});
