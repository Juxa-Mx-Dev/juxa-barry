"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { generarParDeClaves, firmar, verificarFirma, sha256Hex } = require("./signing");
const { compararVersiones } = require("./version");
const { empaquetar } = require("../../scripts/pack-extensions");
const remote = require("./remote");
const { ExtensionInstaller } = require("./installer");
const { ExtensionStore } = require("./store");

const par = generarParDeClaves();
const otro = generarParDeClaves();
const KEY = "test-1";
const claves = { [KEY]: par.publicKeyPem };

function catalogo(extra = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "pack-"));
  const cat = empaquetar({ privateKeyPem: par.privateKeyPem, keyId: KEY, runtimeMin: "0.1.8", outDir: out, ...extra });
  return { out, cat };
}
function mkInstalador() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "inst-"));
  const store = new ExtensionStore(path.join(root, "extensions.json"));
  const instalador = new ExtensionInstaller({ filesRoot: path.join(root, "extensions"), store });
  return { store, instalador };
}
const fetchDe = (out, mod = (b) => b) => async (url) => {
  const f = String(url).split("/").pop();
  const cat = JSON.parse(fs.readFileSync(path.join(out, "catalog.json")));
  const e = cat.extensions.find((x) => `${x.id}/download/${x.version}` === String(url).split("/extensions/")[1]);
  const buf = mod(fs.readFileSync(path.join(out, e.paquete.archivo)));
  return { ok: true, status: 200, headers: new Map(), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) , f };
};

test("versiones: orden numérico y rechazo de inválidas", () => {
  assert.equal(compararVersiones("0.1.10", "0.1.8"), 1);
  assert.equal(compararVersiones("1.0", "1.0.0"), 0);
  assert.equal(compararVersiones("1.0.0", "1.0.1"), -1);
  assert.equal(compararVersiones("x", "1.0.0"), null);
});

test("firma: válida, y falla con payload alterado o clave distinta", () => {
  const d = { id: "ext_a-12345678", version: "1.0.0", sha256: "a".repeat(64), size: 10, runtimeMin: "0.1.8", runtimeMax: "" };
  const f = firmar(d, par.privateKeyPem);
  assert.equal(verificarFirma(d, f, par.publicKeyPem), true);
  assert.equal(verificarFirma({ ...d, version: "1.0.1" }, f, par.publicKeyPem), false);
  assert.equal(verificarFirma(d, f, otro.publicKeyPem), false);
  assert.equal(verificarFirma(d, "basura", par.publicKeyPem), false);
});

test("pack: determinista y firma las 5 bundled", () => {
  const a = catalogo({ fecha: "2026-12-07T00:00:00.000Z" }).cat;
  const b = catalogo({ fecha: "2026-12-07T00:00:00.000Z" }).cat;
  assert.equal(a.extensions.length, 5);
  assert.deepEqual(a.extensions.map((e) => e.paquete.sha256), b.extensions.map((e) => e.paquete.sha256));
  for (const e of a.extensions) assert.ok(remote.normalizarEntrada(e), e.slug);
});

test("instala desde catálogo y luego no reinstala igual versión", async () => {
  const { out, cat } = catalogo();
  const { store, instalador } = mkInstalador();
  const e = cat.extensions[0];
  const r = await remote.instalarDesdeCatalogo(e, { base: "http://127.0.0.1:1/api/v1", instalador, store, versionApp: "0.1.8", claves, fetchImpl: fetchDe(out) });
  assert.equal(r.estado, "instalar");
  assert.equal(store.get(e.id).version, e.version);
  await assert.rejects(remote.instalarDesdeCatalogo(e, { base: "http://127.0.0.1:1/api/v1", instalador, store, versionApp: "0.1.8", claves, fetchImpl: fetchDe(out) }), { codigo: "al_dia" });
});

test("rechaza: paquete alterado, firma de clave no confiable, runtime incompatible, url http remota", async () => {
  const { out, cat } = catalogo();
  const e = cat.extensions[0];
  const ctx = (extra = {}) => ({ base: "http://127.0.0.1:1/api/v1", ...mkInstalador(), versionApp: "0.1.8", claves, fetchImpl: fetchDe(out), ...extra });
  await assert.rejects(remote.instalarDesdeCatalogo(e, ctx({ fetchImpl: fetchDe(out, (b) => { const c = Buffer.from(b); c[40] ^= 1; return c; }) })), { codigo: "hash_no_coincide" });
  await assert.rejects(remote.instalarDesdeCatalogo(e, ctx({ claves: { [KEY]: otro.publicKeyPem } })), { codigo: "firma_invalida" });
  await assert.rejects(remote.instalarDesdeCatalogo(e, ctx({ claves: {} })), { codigo: "clave_no_confiable" });
  await assert.rejects(remote.instalarDesdeCatalogo(e, ctx({ versionApp: "0.1.7" })), { codigo: "incompatible" });
  await assert.rejects(remote.instalarDesdeCatalogo({ ...e, paquete: { ...e.paquete, url: "http://evil.example/x.zip" } }, ctx()), { codigo: "url_no_https" });
  await assert.rejects(remote.instalarDesdeCatalogo({ ...e, version: "9.9.9" }, ctx()), { codigo: "firma_invalida" });
});

test("estadoEntrada detecta actualización", () => {
  const e = remote.normalizarEntrada(catalogo().cat.extensions[0]);
  assert.equal(remote.estadoEntrada(e, { version: "0.9.0" }, "0.1.8"), "actualizar");
  assert.equal(remote.estadoEntrada(e, { version: e.version }, "0.1.8"), "al_dia");
  assert.equal(remote.estadoEntrada(e, null, "0.1.8"), "instalar");
});

test("entradas inválidas se descartan", () => {
  assert.equal(remote.normalizarEntrada({ id: "x" }), null);
  assert.equal(remote.normalizarEntrada(null), null);
});
