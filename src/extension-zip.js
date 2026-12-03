"use strict";

/**
 * Lector ZIP mínimo, sin dependencias, para instalar extensiones locales.
 *
 * Soporta método 0 (stored) y 8 (deflate), valida CRC y rechaza rutas
 * absolutas/traversal, enlaces simbólicos, cifrado, ZIP64 y archivos que
 * excedan los límites. No escribe en disco: devuelve las entradas en memoria
 * para que el manager las extraiga con sus propias validaciones.
 */

const zlib = require("node:zlib");

const LIMITES = Object.freeze({
  maxEntradas: 2000,
  maxNombre: 300,
  maxBytesPorArchivo: 16 * 1024 * 1024,
  maxBytesTotal: 64 * 1024 * 1024,
});

const FIRMA_EOCD = 0x06054b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_LOCAL = 0x04034b50;

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = TABLA_CRC[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Normaliza y valida el nombre de una entrada. Devuelve null si es insegura. */
function limpiarRuta(nombre) {
  const crudo = String(nombre ?? "").replace(/\\/g, "/");
  if (!crudo || crudo.includes("\0")) return null;
  if (crudo.startsWith("/") || /^[a-z]:\//i.test(crudo)) return null;
  const partes = [];
  for (const parte of crudo.split("/")) {
    if (!parte || parte === ".") continue;
    if (parte === "..") return null;
    if (parte.length > LIMITES.maxNombre) return null;
    partes.push(parte);
  }
  if (partes.length === 0) return null;
  const limpio = partes.join("/");
  return limpio.length > LIMITES.maxNombre ? null : limpio;
}

function buscarEOCD(buffer) {
  const minimo = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minimo; i -= 1) {
    if (buffer.readUInt32LE(i) !== FIRMA_EOCD) continue;
    const comentario = buffer.readUInt16LE(i + 20);
    if (i + 22 + comentario === buffer.length) return i;
  }
  return -1;
}

function leerZip(buffer, opciones = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("zip_vacio");
  }
  if (buffer.length < 22) throw new Error("zip_eocd_no_encontrado");
  const limites = { ...LIMITES, ...(opciones.limites || {}) };
  const eocd = buscarEOCD(buffer);
  if (eocd < 0) throw new Error("zip_eocd_no_encontrado");

  const totalEntradas = buffer.readUInt16LE(eocd + 10);
  const tamanoCentral = buffer.readUInt32LE(eocd + 12);
  const offsetCentral = buffer.readUInt32LE(eocd + 16);
  if (totalEntradas === 0xffff || tamanoCentral === 0xffffffff || offsetCentral === 0xffffffff) {
    throw new Error("zip64_no_soportado");
  }
  if (buffer.readUInt16LE(eocd + 4) !== 0 || buffer.readUInt16LE(eocd + 6) !== 0) {
    throw new Error("zip_multivolumen_no_soportado");
  }
  if (totalEntradas > limites.maxEntradas) throw new Error("zip_demasiadas_entradas");
  if (offsetCentral + tamanoCentral > buffer.length) throw new Error("zip_central_fuera_de_rango");

  const entradas = [];
  let offset = offsetCentral;
  let bytesTotal = 0;

  for (let indice = 0; indice < totalEntradas; indice += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== FIRMA_CENTRAL) {
      throw new Error("zip_entrada_central_invalida");
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const metodo = buffer.readUInt16LE(offset + 10);
    const crcEsperado = buffer.readUInt32LE(offset + 16);
    const comprimido = buffer.readUInt32LE(offset + 20);
    const descomprimido = buffer.readUInt32LE(offset + 24);
    const largoNombre = buffer.readUInt16LE(offset + 28);
    const largoExtra = buffer.readUInt16LE(offset + 30);
    const largoComentario = buffer.readUInt16LE(offset + 32);
    const discoInicio = buffer.readUInt16LE(offset + 34);
    const atributosExternos = buffer.readUInt32LE(offset + 38);
    const offsetLocal = buffer.readUInt32LE(offset + 42);

    if (discoInicio !== 0) throw new Error("zip_multivolumen_no_soportado");
    if (flags & 0x0001) throw new Error("zip_cifrado_no_soportado");
    if (comprimido === 0xffffffff || descomprimido === 0xffffffff) {
      throw new Error("zip64_no_soportado");
    }
    if (offset + 46 + largoNombre + largoExtra + largoComentario > buffer.length) {
      throw new Error("zip_entrada_central_truncada");
    }
    const nombreCrudo = buffer.subarray(offset + 46, offset + 46 + largoNombre).toString("utf8");
    const nombre = limpiarRuta(nombreCrudo);
    if (!nombre) throw new Error("zip_ruta_insegura");
    const esDirectorio = nombreCrudo.endsWith("/") || nombreCrudo.endsWith("\\");
    const modoUnix = (atributosExternos >>> 16) & 0xf000;
    if (modoUnix === 0xa000) throw new Error("zip_enlace_simbolico_no_soportado");

    offset += 46 + largoNombre + largoExtra + largoComentario;
    if (esDirectorio) {
      entradas.push({ name: nombre, directory: true, data: Buffer.alloc(0), method: metodo });
      continue;
    }

    if (metodo !== 0 && metodo !== 8) throw new Error("zip_metodo_no_soportado");
    if (descomprimido > limites.maxBytesPorArchivo) throw new Error("zip_archivo_demasiado_grande");
    bytesTotal += descomprimido;
    if (bytesTotal > limites.maxBytesTotal) throw new Error("zip_demasiado_grande");

    if (offsetLocal + 30 > buffer.length || buffer.readUInt32LE(offsetLocal) !== FIRMA_LOCAL) {
      throw new Error("zip_cabecera_local_invalida");
    }
    const nombreLocal = buffer.readUInt16LE(offsetLocal + 26);
    const extraLocal = buffer.readUInt16LE(offsetLocal + 28);
    const inicioDatos = offsetLocal + 30 + nombreLocal + extraLocal;
    if (inicioDatos + comprimido > buffer.length) throw new Error("zip_datos_fuera_de_rango");

    const comprimidoBuf = buffer.subarray(inicioDatos, inicioDatos + comprimido);
    let datos;
    if (metodo === 0) {
      datos = Buffer.from(comprimidoBuf);
    } else {
      try {
        datos = zlib.inflateRawSync(comprimidoBuf, {
          maxOutputLength: limites.maxBytesPorArchivo,
        });
      } catch {
        throw new Error("zip_deflate_invalido");
      }
    }
    if (datos.length !== descomprimido) throw new Error("zip_tamano_incoherente");
    if (crc32(datos) !== crcEsperado) throw new Error("zip_crc_invalido");
    entradas.push({ name: nombre, directory: false, data: datos, method: metodo });
  }

  return entradas;
}

module.exports = { LIMITES, crc32, limpiarRuta, leerZip };
