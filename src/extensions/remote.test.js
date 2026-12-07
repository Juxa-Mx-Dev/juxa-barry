"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { ExtensionStore } = require("./store");
const { ExtensionInstaller, ExtensionError } = require("./installer");
const { crearInstaladorRemoto, digestDeArchivos, sha256Hex } = require("./remote");

const BASE = "https://catalogo.example/api/v1";

function base() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "juxy-remoto-"));
  const filesRoot = path.join(root, "userData", "extensions");
  const store = new ExtensionStore(path.join(root, "userData", "extensions.json"));
  return { root, filesRoot, store, installer: new ExtensionInstaller({ filesRoot, store }) };
}

function generarLlaves() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }),
    privateKey,
  };
}

function firmar({ id, version, digest, privateKey }) {
  const mensaje = `juxy-ext-v1\n${id}\n${version}\n${digest}\n`;
  return crypto.sign(null, Buffer.from(mensaje, "utf8"), privateKey).toString("base64");
}

function construirPaquete({ id, name, version, contenido = "console.log('remoto');" }) {
  const manifest = {
    manifest_version: 3,
    name,
    version,
    description: "Extensión remota de prueba",
    permissions: ["storage"],
    content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
  };
  const manifestBuffer = Buffer.from(JSON.stringify(manifest), "utf8");
  const contentBuffer = Buffer.from(contenido, "utf8");
  const archivos = [
    { ruta: "manifest.json", bytes: manifestBuffer.length, sha256: sha256Hex(manifestBuffer) },
    { ruta: "content.js", bytes: contentBuffer.length, sha256: sha256Hex(contentBuffer) },
  ].sort((a, b) => (a.ruta < b.ruta ? -1 : 1));
  const digest = digestDeArchivos(archivos);
  return { manifest, manifestBuffer, contentBuffer, archivos, digest };
}

function montarPaquete({ id, name, version, privateKey, contenido, alterarArchivos }) {
  const p = construirPaquete({ id, name, version, contenido });
  const firmaValor = firmar({ id, version, digest: p.digest, privateKey });
  const detalle = {
    id,
    nombre: name,
    descripcion: "Prueba",
    version,
    autor: "JUXA",
    permisos: ["storage"],
    archivos: p.archivos.map((a) => ({ ruta: a.ruta, bytes: a.bytes, sha256: a.sha256 })),
    digest: p.digest,
    firma: { algoritmo: "ed25519", estado: "verificada", valor: firmaValor },
  };
  const archivos = new Map([
    ["manifest.json", p.manifestBuffer],
    ["content.js", p.contentBuffer],
  ]);
  if (alterarArchivos) alterarArchivos(archivos, detalle);
  return { detalle, archivos };
}

function crearServidor(paquetes) {
  return async (url) => {
    const u = new URL(url);
    const prefijo = "/api/v1/extensions/";
    if (!u.pathname.startsWith(prefijo)) return { ok: false, status: 404, url };
    const rel = u.pathname.slice(prefijo.length);
    const partes = rel.split("/");
    const id = decodeURIComponent(partes[0]);
    const pkg = paquetes.get(id);
    if (!pkg) return { ok: false, status: 404, url };
    if (partes.length === 1) {
      return {
        ok: true,
        status: 200,
        url,
        async json() { return pkg.detalle; },
        async text() { return JSON.stringify(pkg.detalle); },
        async arrayBuffer() { return Uint8Array.from(Buffer.from(JSON.stringify(pkg.detalle))).buffer; },
      };
    }
    if (partes[1] === "files") {
      const ruta = partes.slice(2).map((s) => decodeURIComponent(s)).join("/");
      const buffer = pkg.archivos.get(ruta);
      if (!buffer) return { ok: false, status: 404, url };
      return {
        ok: true,
        status: 200,
        url,
        async json() { return JSON.parse(buffer.toString("utf8")); },
        async text() { return buffer.toString("utf8"); },
        async arrayBuffer() { return Uint8Array.from(buffer).buffer; },
      };
    }
    return { ok: false, status: 404, url };
  };
}

test("instala desde el catálogo una extensión firmada válidamente", async () => {
  const { store, installer } = base();
  const { publicKeyPem, privateKey } = generarLlaves();
  const id = "demo-remota";
  const paq = montarPaquete({ id, name: "Demo remota", version: "1.0.0", privateKey });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem, fetchFn: crearServidor(new Map([[id, paq]])), installer });

  const detalle = await remoto.obtenerDetalle(id);
  assert.equal(detalle.id, id);
  assert.deepEqual(detalle.permisos, ["storage"]);

  const registro = await remoto.instalar(id);
  assert.equal(registro.source, "folder");
  assert.equal(registro.version, "1.0.0");
  assert.equal(store.list().length, 1);
  assert.equal(installer.leerArchivo(registro.id, "content.js"), "console.log('remoto');");
});

test("rechaza una firma inválida (firma mala)", async () => {
  const { installer } = base();
  const { publicKeyPem } = generarLlaves();
  const { privateKey: otraPrivada } = generarLlaves();
  const id = "demo";
  const paq = montarPaquete({ id, name: "Demo", version: "1.0.0", privateKey: otraPrivada });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem, fetchFn: crearServidor(new Map([[id, paq]])), installer });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "firma_invalida");
});

test("sin llave pública no instala (fail-closed)", async () => {
  const { installer } = base();
  const { privateKey } = generarLlaves();
  const id = "demo";
  const paq = montarPaquete({ id, name: "Demo", version: "1.0.0", privateKey });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem: "", fetchFn: crearServidor(new Map([[id, paq]])), installer });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "sin_llave_publica");
});

test("rechaza un archivo cuyo contenido no coincide con el sha256", async () => {
  const { installer } = base();
  const { publicKeyPem, privateKey } = generarLlaves();
  const id = "demo";
  const paq = montarPaquete({
    id,
    name: "Demo",
    version: "1.0.0",
    privateKey,
    alterarArchivos: (archivos) => archivos.set("content.js", Buffer.from("console.log('REMOTO');")),
  });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem, fetchFn: crearServidor(new Map([[id, paq]])), installer });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "archivo_sha256");
});

test("rechaza rutas con traversal en el detalle", async () => {
  const { installer } = base();
  const { publicKeyPem, privateKey } = generarLlaves();
  const id = "demo";
  const paq = montarPaquete({ id, name: "Demo", version: "1.0.0", privateKey });
  paq.detalle.archivos.push({ ruta: "../evil.js", bytes: 0, sha256: "0".repeat(64) });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem, fetchFn: crearServidor(new Map([[id, paq]])), installer });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "archivo_invalido");
});

test("no permite downgrade respecto a la versión instalada", async () => {
  const { root, installer } = base();
  const { publicKeyPem, privateKey } = generarLlaves();

  const local = path.join(root, "fuente-local");
  fs.mkdirSync(local, { recursive: true });
  fs.writeFileSync(
    path.join(local, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Demo remota",
      version: "1.1.0",
      permissions: ["storage"],
      content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
    }),
  );
  fs.writeFileSync(path.join(local, "content.js"), "console.log('local');");
  const instalada = installer.instalarDesdeCarpeta(local);
  assert.equal(instalada.version, "1.1.0");

  const id = "demo-remota";
  const paq = montarPaquete({ id, name: "Demo remota", version: "1.0.0", privateKey });
  const remoto = crearInstaladorRemoto({ baseUrl: BASE, publicKeyPem, fetchFn: crearServidor(new Map([[id, paq]])), installer });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "downgrade");
});

test("rechaza cuando la version firmada no coincide con el manifest", async () => {
  const { installer } = base();
  const { publicKeyPem, privateKey } = generarLlaves();
  const id = "demo";
  const manifest = {
    manifest_version: 3,
    name: "Demo",
    version: "1.1.0",
    permissions: ["storage"],
    content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
  };
  const manifestBuffer = Buffer.from(JSON.stringify(manifest), "utf8");
  const contentBuffer = Buffer.from("console.log(1);", "utf8");
  const archivos = [
    { ruta: "manifest.json", bytes: manifestBuffer.length, sha256: sha256Hex(manifestBuffer) },
    { ruta: "content.js", bytes: contentBuffer.length, sha256: sha256Hex(contentBuffer) },
  ].sort((a, b) => (a.ruta < b.ruta ? -1 : 1));
  const digest = digestDeArchivos(archivos);
  const versionFirmada = "1.0.0";
  const firmaValor = firmar({ id, version: versionFirmada, digest, privateKey });
  const detalle = {
    id,
    nombre: "Demo",
    version: versionFirmada,
    permisos: ["storage"],
    archivos,
    digest,
    firma: { algoritmo: "ed25519", estado: "verificada", valor: firmaValor },
  };
  const archivosMap = new Map([
    ["manifest.json", manifestBuffer],
    ["content.js", contentBuffer],
  ]);
  const remoto = crearInstaladorRemoto({
    baseUrl: BASE,
    publicKeyPem,
    fetchFn: crearServidor(new Map([[id, { detalle, archivos: archivosMap }]])),
    installer,
  });
  await assert.rejects(() => remoto.instalar(id), (e) => e instanceof ExtensionError && e.codigo === "version_no_coincide");
});
