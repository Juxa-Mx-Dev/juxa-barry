"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { leerZip, limpiarRuta } = require("./extension-zip");
const { crearZip } = require("../test/fixtures/crear-zip");

test("lee entradas stored y deflate con CRC válido", () => {
  const zip = crearZip([
    { name: "manifest.json", data: '{"name":"Demo"}', deflate: true },
    { name: "content.js", data: "console.log('ok')" },
    { name: "icons/", directory: true },
  ]);
  const entradas = leerZip(zip);
  assert.equal(entradas.length, 3);
  assert.equal(entradas[0].name, "manifest.json");
  assert.equal(entradas[0].data.toString("utf8"), '{"name":"Demo"}');
  assert.equal(entradas[1].data.toString("utf8"), "console.log('ok')");
  assert.equal(entradas[2].directory, true);
});

test("normaliza rutas seguras y rechaza traversal/absolutas", () => {
  assert.equal(limpiarRuta("a\\b\\c.js"), "a/b/c.js");
  assert.equal(limpiarRuta("./a//b.js"), "a/b.js");
  assert.equal(limpiarRuta("../evil.js"), null);
  assert.equal(limpiarRuta("a/../../evil.js"), null);
  assert.equal(limpiarRuta("/etc/passwd"), null);
  assert.equal(limpiarRuta("C:/Windows/evil.js"), null);
  assert.equal(limpiarRuta(""), null);
});

test("rechaza zip-slip antes de devolver entradas", () => {
  const zip = crearZip([{ name: "../manifest.json", data: "{}" }]);
  assert.throws(() => leerZip(zip), /zip_ruta_insegura/);
});

test("rechaza cifrado, symlinks y CRC corrupto", () => {
  const cifrado = crearZip([{ name: "manifest.json", data: "{}" }], { flagsExtra: 0x0001 });
  assert.throws(() => leerZip(cifrado), /zip_cifrado_no_soportado/);

  const symlink = crearZip([{ name: "link", data: "/etc/passwd" }], {
    modoExterno: 0o120777 << 16,
  });
  assert.throws(() => leerZip(symlink), /zip_enlace_simbolico_no_soportado/);

  const zip = crearZip([{ name: "manifest.json", data: "{}" }]);
  const nombre = Buffer.byteLength("manifest.json");
  zip[30 + nombre] ^= 0xff; // altera el contenido, no la cabecera
  assert.throws(() => leerZip(zip), /zip_crc_invalido|zip_deflate_invalido/);
});

test("respeta límites configurables", () => {
  const zip = crearZip([
    { name: "a.txt", data: "a" },
    { name: "b.txt", data: "b" },
  ]);
  assert.throws(
    () => leerZip(zip, { limites: { maxEntradas: 1 } }),
    /zip_demasiadas_entradas/,
  );
});

test("rechaza archivos truncados o sin EOCD", () => {
  assert.throws(() => leerZip(Buffer.from("no es un zip")), /zip_eocd_no_encontrado/);
  const zip = crearZip([{ name: "a.txt", data: "a" }]);
  assert.throws(() => leerZip(zip.subarray(0, zip.length - 5)), /zip_eocd_no_encontrado/);
});
