"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ZipError, crc32, leerEntradasZip, detectarPrefijo, extraerEntradasA, validarNombreEntrada } = require("./zip");
const { crearZip } = require("../../test/zip-builder");

function porCodigo(fn, codigo) {
  assert.throws(fn, (error) => error instanceof ZipError && error.codigo === codigo);
}

test("lee un ZIP deflate y almacenado con CRC válido", () => {
  const buffer = crearZip([
    { nombre: "manifest.json", datos: '{"name":"Demo"}' },
    { nombre: "content.js", datos: "document.body.dataset.demo='1';", metodo: 0 },
  ]);
  const entradas = leerEntradasZip(buffer);
  assert.equal(entradas.length, 2);
  assert.equal(entradas[0].datos.toString("utf8"), '{"name":"Demo"}');
  assert.equal(crc32(Buffer.from("hola")), 0x6fa0f988);
});

test("rechaza traversal, rutas absolutas y backslash", () => {
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "../evil.js", datos: "x" }])), "zip_traversal");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "/abs.js", datos: "x" }])), "zip_nombre_absoluto");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a\\b.js", datos: "x" }])), "zip_nombre_separador");
  assert.throws(() => validarNombreEntrada("a//b.js"), ZipError);
});

test("rechaza symlinks, cifrado, método desconocido y duplicados", () => {
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "link", datos: "/etc/passwd", symlink: true }])), "zip_symlink");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "x", flags: 1 }])), "zip_cifrado");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "x", metodo: 99 }])), "zip_metodo_no_soportado");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "x" }, { nombre: "a.js", datos: "y" }])), "zip_duplicado");
});

test("rechaza CRC inválido y respeta límites", () => {
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "contenido", crcInvalido: true }])), "zip_crc");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "x" }, { nombre: "b.js", datos: "y" }]), { maxEntradas: 1 }), "zip_demasiadas_entradas");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "12345" }]), { maxFileBytes: 4 }), "zip_archivo_grande");
  porCodigo(() => leerEntradasZip(crearZip([{ nombre: "a.js", datos: "123" }, { nombre: "b.js", datos: "456" }]), { maxTotalBytes: 5 }), "zip_total_grande");
});

test("detecta la carpeta raíz y extrae quitando el prefijo", () => {
  const entradas = leerEntradasZip(
    crearZip([
      { nombre: "mi-ext/manifest.json", datos: '{"name":"Demo"}' },
      { nombre: "mi-ext/content.js", datos: "console.log(1);" },
    ]),
  );
  assert.equal(detectarPrefijo(entradas), "mi-ext/");
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "barry-zip-"));
  const escritos = extraerEntradasA(entradas, destino, { prefijo: "mi-ext/" });
  assert.deepEqual(escritos.sort(), ["content.js", "manifest.json"]);
  assert.equal(fs.readFileSync(path.join(destino, "content.js"), "utf8"), "console.log(1);");
});

test("rechaza entradas fuera de la raíz declarada y ZIP truncado", () => {
  const entradas = leerEntradasZip(
    crearZip([{ nombre: "mi-ext/manifest.json", datos: "{}" }, { nombre: "otro/archivo.js", datos: "x" }]),
  );
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "barry-zip-"));
  assert.throws(() => extraerEntradasA(entradas, destino, { prefijo: "mi-ext/" }), ZipError);
  porCodigo(() => leerEntradasZip(Buffer.from("no es un zip")), "zip_incompleto");
  const buffer = crearZip([{ nombre: "a.js", datos: "x" }]);
  porCodigo(() => leerEntradasZip(buffer.subarray(0, buffer.length - 30)), "zip_sin_eocd");
});
