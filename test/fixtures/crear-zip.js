"use strict";

/** Generador ZIP mínimo para tests (stored/deflate), sin dependencias. */
const zlib = require("node:zlib");
const { crc32 } = require("../../src/extension-zip");

function crearZip(archivos, { flagsExtra = 0, modoExterno = 0 } = {}) {
  const locales = [];
  const central = [];
  let offset = 0;
  for (const archivo of archivos) {
    const nombre = Buffer.from(archivo.name, "utf8");
    const contenido = archivo.directory ? Buffer.alloc(0) : Buffer.from(archivo.data ?? "");
    const comprimido =
      archivo.directory || !archivo.deflate ? contenido : zlib.deflateRawSync(contenido);
    const metodo = archivo.directory || !archivo.deflate ? 0 : 8;
    const flags = 0x0800 | flagsExtra;
    const crc = crc32(contenido);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(contenido.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, comprimido);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(flags, 8);
    cen.writeUInt16LE(metodo, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(comprimido.length, 20);
    cen.writeUInt32LE(contenido.length, 24);
    cen.writeUInt16LE(nombre.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(modoExterno >>> 0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nombre);

    offset += local.length + nombre.length + comprimido.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(archivos.length, 8);
  eocd.writeUInt16LE(archivos.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, cd, eocd]);
}

module.exports = { crearZip };
