#!/usr/bin/env node
"use strict";

/**
 * Empaqueta y firma las extensiones bundled -> dist-extensions/{catalog.json,*.zip}
 *   JUXY_EXT_SIGNING_KEY_STAGING=<PEM pkcs8 ed25519> JUXY_EXT_KEY_ID=juxy-staging-1 \
 *   node scripts/pack-extensions.js [--out dir] [--base-url /api/v1/extensions]
 *   node scripts/pack-extensions.js --gen-key   # imprime par de claves (solo setup)
 * ZIP determinista (orden alfabético, fechas 0): mismo contenido => mismo sha256.
 */

const fs = require("node:fs");
const path = require("node:path");
const { crearZip } = require("../test/zip-builder");
const { validarManifest } = require("../src/extensions/manifest");
const { idParaManifest } = require("../src/extensions/installer");
const { sha256Hex, firmar, generarParDeClaves, ALG } = require("../src/extensions/signing");
const { BUNDLED_DIR } = require("../src/extensions/bundled");

function listarArchivos(dir, base = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listarArchivos(dir, rel));
    else if (e.isFile()) out.push(rel);
  }
  return out.sort();
}

function empaquetar({ privateKeyPem, keyId, runtimeMin, runtimeMax = "", outDir, urlBase = "/api/v1/extensions", fecha = new Date().toISOString() }) {
  fs.mkdirSync(outDir, { recursive: true });
  const extensions = [];
  for (const slug of fs.readdirSync(BUNDLED_DIR).sort()) {
    const dir = path.join(BUNDLED_DIR, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const res = validarManifest(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")));
    if (!res.ok) throw new Error(`${slug}: manifest inválido ${JSON.stringify(res.errores)}`);
    const m = res.manifest;
    const zip = crearZip(listarArchivos(dir).map((n) => ({ nombre: n, datos: fs.readFileSync(path.join(dir, n)) })));
    const id = idParaManifest(m);
    const sha256 = sha256Hex(zip);
    const archivo = `${slug}-${m.version}.zip`;
    fs.writeFileSync(path.join(outDir, archivo), zip);
    const valor = firmar({ id, version: m.version, sha256, size: zip.length, runtimeMin, runtimeMax }, privateKeyPem);
    extensions.push({
      id, slug, nombre: m.name, descripcion: m.description, version: m.version, autor: "JUXA",
      permisos: (m.permissions || []).map((p) => (typeof p === "string" ? p : p.id || String(p))),
      runtime: { min: runtimeMin, ...(runtimeMax ? { max: runtimeMax } : {}) },
      paquete: { url: `${urlBase}/${id}/download/${m.version}`, archivo, sha256, size: zip.length },
      firma: { alg: ALG, keyId, valor },
      publicado: fecha,
    });
  }
  const catalogo = { schema: "juxy-ext-catalog/1", generado: fecha, extensions };
  fs.writeFileSync(path.join(outDir, "catalog.json"), `${JSON.stringify(catalogo, null, 2)}\n`);
  return catalogo;
}

module.exports = { empaquetar };

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  if (args.includes("--gen-key")) {
    const p = generarParDeClaves();
    process.stdout.write(`${p.publicKeyPem}\n${p.privateKeyPem}`);
    process.exit(0);
  }
  const pem = process.env.JUXY_EXT_SIGNING_KEY_STAGING;
  const keyId = process.env.JUXY_EXT_KEY_ID;
  if (!pem || !keyId) {
    console.error("Falta JUXY_EXT_SIGNING_KEY_STAGING o JUXY_EXT_KEY_ID.");
    process.exit(2);
  }
  const pkg = require("../package.json");
  const cat = empaquetar({
    privateKeyPem: pem.replace(/\\n/g, "\n"), keyId,
    runtimeMin: arg("--runtime-min", "0.1.8"), runtimeMax: arg("--runtime-max", ""),
    outDir: path.resolve(arg("--out", "dist-extensions")), urlBase: arg("--base-url", "/api/v1/extensions"),
  });
  console.log(`${cat.extensions.length} extensiones firmadas (${keyId}), app ${pkg.version}`);
}
