"use strict";

/**
 * Lector ZIP mínimo y fail-closed para instalar extensiones locales.
 * Solo ZIP clásico (no ZIP64), sin cifrado, métodos 0 y 8. Valida nombres,
 * symlinks, duplicados, tamaños, CRC y coherencia con el header local.
 */

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const FIRMA_EOCD = 0x06054b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_LOCAL = 0x04034b50;
const MAX_COMENTARIO = 0xffff;
const MAX_RUTA = 200;

class ZipError extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = "ZipError";
    this.codigo = codigo;
  }
}

let tablaCrc32 = null;
function tabla() {
  if (tablaCrc32) return tablaCrc32;
  const valores = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    valores[i] = c >>> 0;
  }
  tablaCrc32 = valores;
  return valores;
}

function crc32(buffer) {
  const valores = tabla();
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = valores[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function validarNombreEntrada(nombre) {
  const valor = String(nombre || "");
  if (!valor) throw new ZipError("zip_nombre_vacio", "El ZIP contiene una entrada sin nombre.");
  if (valor.length > MAX_RUTA) throw new ZipError("zip_nombre_largo", `Una entrada supera ${MAX_RUTA} caracteres.`);
  if (/[\u0000-\u001f\u007f]/.test(valor) || valor.includes("\0")) {
    throw new ZipError("zip_nombre_control", "Una entrada contiene caracteres de control.");
  }
  if (valor.includes("\\")) throw new ZipError("zip_nombre_separador", "Las entradas deben usar / como separador.");
  if (valor.startsWith("/") || valor.startsWith("//") || /^[a-zA-Z]:/.test(valor)) {
    throw new ZipError("zip_nombre_absoluto", "El ZIP contiene una ruta absoluta.");
  }
  const esDirectorio = valor.endsWith("/");
  const segmentos = (esDirectorio ? valor.slice(0, -1) : valor).split("/");
  if (segmentos.length === 0) throw new ZipError("zip_nombre_vacio", "El ZIP contiene una entrada sin nombre.");
  for (const segmento of segmentos) {
    if (!segmento) throw new ZipError("zip_nombre_vacio", "El ZIP contiene un segmento vacío.");
    if (segmento === "." || segmento === "..") throw new ZipError("zip_traversal", `Ruta no permitida en el ZIP: ${valor}.`);
  }
  return { nombre: valor, esDirectorio };
}

function buscarEocd(buffer) {
  if (buffer.length < 22) throw new ZipError("zip_incompleto", "El ZIP es demasiado pequeño.");
  const inicio = Math.max(0, buffer.length - 22 - MAX_COMENTARIO);
  for (let i = buffer.length - 22; i >= inicio; i -= 1) {
    if (buffer.readUInt32LE(i) === FIRMA_EOCD) return i;
  }
  throw new ZipError("zip_sin_eocd", "No se encontró el directorio central del ZIP.");
}

function leerEntradasZip(buffer, { maxEntradas = 500, maxTotalBytes = 10 * 1024 * 1024, maxFileBytes = 2 * 1024 * 1024 } = {}) {
  if (!Buffer.isBuffer(buffer)) throw new ZipError("zip_tipo", "El ZIP debe ser un Buffer.");
  if (!Number.isFinite(maxEntradas) || maxEntradas <= 0) throw new ZipError("zip_limites", "Límite de entradas inválido.");
  const eocd = buscarEocd(buffer);
  const disco = buffer.readUInt16LE(eocd + 4);
  const discoCentral = buffer.readUInt16LE(eocd + 6);
  const entradasDisco = buffer.readUInt16LE(eocd + 8);
  const totalEntradas = buffer.readUInt16LE(eocd + 10);
  const tamanoCentral = buffer.readUInt32LE(eocd + 12);
  const offsetCentral = buffer.readUInt32LE(eocd + 16);
  const largoComentario = buffer.readUInt16LE(eocd + 20);
  if (disco !== 0 || discoCentral !== 0 || entradasDisco !== totalEntradas) {
    throw new ZipError("zip_multidisco", "El ZIP multi-disco no está soportado.");
  }
  if (totalEntradas === 0xffff || tamanoCentral === 0xffffffff || offsetCentral === 0xffffffff) {
    throw new ZipError("zip64_no_soportado", "ZIP64 no está soportado.");
  }
  if (totalEntradas > maxEntradas) throw new ZipError("zip_demasiadas_entradas", `El ZIP supera ${maxEntradas} entradas.`);
  if (eocd + 22 + largoComentario > buffer.length) throw new ZipError("zip_comentario_invalido", "Comentario del ZIP truncado.");
  if (offsetCentral + tamanoCentral > buffer.length) throw new ZipError("zip_central_truncado", "Directorio central truncado.");

  const entradas = [];
  const nombres = new Set();
  let total = 0;
  let cursor = offsetCentral;

  for (let indice = 0; indice < totalEntradas; indice += 1) {
    if (cursor + 46 > buffer.length) throw new ZipError("zip_central_truncado", "Entrada central truncada.");
    if (buffer.readUInt32LE(cursor) !== FIRMA_CENTRAL) throw new ZipError("zip_central_invalido", "Firma central inválida.");
    const flags = buffer.readUInt16LE(cursor + 8);
    const metodo = buffer.readUInt16LE(cursor + 10);
    const esperadoCrc = buffer.readUInt32LE(cursor + 16);
    const comprimido = buffer.readUInt32LE(cursor + 20);
    const descomprimido = buffer.readUInt32LE(cursor + 24);
    const largoNombre = buffer.readUInt16LE(cursor + 28);
    const largoExtra = buffer.readUInt16LE(cursor + 30);
    const largoComentarioEntrada = buffer.readUInt16LE(cursor + 32);
    const discoEntrada = buffer.readUInt16LE(cursor + 34);
    const atributos = buffer.readUInt32LE(cursor + 38);
    const offsetLocal = buffer.readUInt32LE(cursor + 42);
    const finNombre = cursor + 46 + largoNombre;
    const finEntrada = finNombre + largoExtra + largoComentarioEntrada;
    if (finEntrada > buffer.length) throw new ZipError("zip_central_truncado", "Entrada central truncada.");
    if (flags & 0x1) throw new ZipError("zip_cifrado", "El ZIP está cifrado y no está soportado.");
    if (discoEntrada !== 0) throw new ZipError("zip_multidisco", "El ZIP multi-disco no está soportado.");
    if (metodo !== 0 && metodo !== 8) {
      throw new ZipError("zip_metodo_no_soportado", `Método de compresión ${metodo} no soportado (solo 0 y 8).`);
    }
    if (comprimido === 0xffffffff || descomprimido === 0xffffffff) {
      throw new ZipError("zip64_no_soportado", "ZIP64 no está soportado.");
    }
    const modo = (atributos >>> 16) & 0xffff;
    if ((modo & 0o170000) === 0o120000) throw new ZipError("zip_symlink", "El ZIP contiene un symlink.");

    const nombreBuffer = buffer.subarray(cursor + 46, finNombre);
    const validado = validarNombreEntrada(nombreBuffer.toString("utf8"));
    if (nombres.has(validado.nombre)) throw new ZipError("zip_duplicado", `Entrada duplicada: ${validado.nombre}.`);
    nombres.add(validado.nombre);
    if (descomprimido > maxFileBytes) {
      throw new ZipError("zip_archivo_grande", `Una entrada supera ${maxFileBytes} bytes descomprimidos.`);
    }
    total += descomprimido;
    if (total > maxTotalBytes) throw new ZipError("zip_total_grande", `El ZIP supera ${maxTotalBytes} bytes.`);

    if (offsetLocal + 30 > buffer.length) throw new ZipError("zip_local_truncado", "Header local truncado.");
    if (buffer.readUInt32LE(offsetLocal) !== FIRMA_LOCAL) throw new ZipError("zip_local_invalido", "Firma local inválida.");
    const nombreLocal = buffer.readUInt16LE(offsetLocal + 26);
    const extraLocal = buffer.readUInt16LE(offsetLocal + 28);
    const inicioDatos = offsetLocal + 30 + nombreLocal + extraLocal;
    if (inicioDatos + comprimido > buffer.length) throw new ZipError("zip_datos_truncados", "Datos de una entrada truncados.");
    const nombreLocalBuffer = buffer.subarray(offsetLocal + 30, offsetLocal + 30 + nombreLocal);
    if (!nombreLocalBuffer.equals(nombreBuffer)) {
      throw new ZipError("zip_nombre_incoherente", "El nombre local no coincide con el directorio central.");
    }

    const crudo = buffer.subarray(inicioDatos, inicioDatos + comprimido);
    let datos;
    if (validado.esDirectorio) {
      datos = Buffer.alloc(0);
      if (descomprimido !== 0) throw new ZipError("zip_directorio_datos", "Un directorio declara contenido.");
    } else if (metodo === 0) {
      if (comprimido !== descomprimido) throw new ZipError("zip_tamano_incoherente", "Entrada almacenada con tamaños incoherentes.");
      datos = Buffer.from(crudo);
    } else {
      try {
        datos = zlib.inflateRawSync(crudo, { maxOutputLength: Math.min(maxFileBytes, Math.max(descomprimido, 1)) });
      } catch {
        throw new ZipError("zip_inflate", "No se pudo descomprimir una entrada.");
      }
      if (datos.length !== descomprimido) throw new ZipError("zip_tamano_incoherente", "Tamaño descomprimido distinto al declarado.");
    }
    if (!validado.esDirectorio && crc32(datos) !== esperadoCrc) throw new ZipError("zip_crc", "CRC inválido.");
    entradas.push({ nombre: validado.nombre, directorio: validado.esDirectorio, datos, tamano: datos.length });
    cursor = finEntrada;
  }
  return entradas;
}

function detectarPrefijo(entradas) {
  const nombres = new Set(entradas.map((entrada) => entrada.nombre));
  if (nombres.has("manifest.json")) return "";
  const candidatos = [...nombres]
    .map((nombre) => /^([^/]+)\/manifest\.json$/.exec(nombre))
    .filter(Boolean)
    .map((coincidencia) => coincidencia[1]);
  const unicos = [...new Set(candidatos)];
  if (unicos.length === 1) return `${unicos[0]}/`;
  if (unicos.length > 1) throw new ZipError("zip_raiz_ambigua", "El ZIP contiene más de un manifest.json en carpetas distintas.");
  return "";
}

function asegurarDentro(destino, relativo) {
  const base = path.resolve(destino);
  const objetivo = path.resolve(base, relativo);
  if (objetivo !== base && !objetivo.startsWith(`${base}${path.sep}`)) {
    throw new ZipError("zip_traversal", `Ruta fuera del destino: ${relativo}.`);
  }
  return objetivo;
}

function extraerEntradasA(entradas, destino, { prefijo = "" } = {}) {
  if (!Array.isArray(entradas)) throw new ZipError("zip_entradas", "Entradas de ZIP inválidas.");
  fs.mkdirSync(destino, { recursive: true });
  const escritos = [];
  for (const entrada of entradas) {
    let relativo = entrada.nombre;
    if (prefijo) {
      if (!relativo.startsWith(prefijo)) {
        throw new ZipError("zip_fuera_raiz", `Entrada fuera de la raíz ${prefijo}: ${entrada.nombre}.`);
      }
      relativo = relativo.slice(prefijo.length);
      if (!relativo) continue;
    }
    const validado = validarNombreEntrada(relativo);
    if (validado.esDirectorio) {
      fs.mkdirSync(asegurarDentro(destino, relativo), { recursive: true });
      continue;
    }
    const objetivo = asegurarDentro(destino, relativo);
    fs.mkdirSync(path.dirname(objetivo), { recursive: true });
    fs.writeFileSync(objetivo, entrada.datos);
    escritos.push(relativo);
  }
  return escritos;
}

module.exports = {
  ZipError,
  crc32,
  leerEntradasZip,
  detectarPrefijo,
  extraerEntradasA,
  validarNombreEntrada,
};
