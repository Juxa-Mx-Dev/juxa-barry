"use strict";

const zlib = require("node:zlib");
const { crc32 } = require("../src/extensions/zip");

function crearZip(entradas) {
  const locales = [];
  const centrales = [];
  let offset = 0;
  for (const entrada of entradas) {
    const datos = Buffer.isBuffer(entrada.datos) ? entrada.datos : Buffer.from(String(entrada.datos || ""), "utf8");
    const nombre = Buffer.from(String(entrada.nombre), "utf8");
    const metodo = entrada.metodo ?? 8;
    const comprimido = metodo === 8 ? zlib.deflateRawSync(datos) : datos;
    const crc = entrada.crcInvalido ? (crc32(datos) ^ 0xffffffff) >>> 0 : crc32(datos);
    const flags = entrada.flags ?? 0x800;
    const atributos = entrada.symlink ? (0o120777 << 16) >>> 0 : 0;
    const local = Buffer.alloc(30 + nombre.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(metodo, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    nombre.copy(local, 30);
    locales.push(local, comprimido);
    const central = Buffer.alloc(46 + nombre.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(atributos, 38);
    central.writeUInt32LE(offset, 42);
    nombre.copy(central, 46);
    centrales.push(central);
    offset += local.length + comprimido.length;
  }
  const directorio = Buffer.concat(centrales);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entradas.length, 8);
  eocd.writeUInt16LE(entradas.length, 10);
  eocd.writeUInt32LE(directorio.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locales, directorio, eocd]);
}

module.exports = { crearZip };
