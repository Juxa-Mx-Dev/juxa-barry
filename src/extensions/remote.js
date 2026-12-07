"use strict";

/**
 * Instalación de extensiones desde el catálogo remoto JUXA, con verificación
 * Ed25519 local. Puro: `fetch` inyectable, sin Electron.
 *
 * Flujo (fail-closed):
 *   1. GET /extensions/:id → detalle (permisos, archivos, digest, firma).
 *   2. Descarga cada archivo (manifest.json incluido) y verifica sha256 y bytes.
 *   3. Recalcula el digest igual que el servidor (líneas "<ruta>:<sha256>\n"
 *      ordenadas por ruta) y verifica la firma
 *      "juxy-ext-v1\n<id>\n<version>\n<digest>\n" con la llave pública PEM.
 *   4. Comprueba que id/version firmados coinciden con el manifest y que no
 *      hay downgrade respecto a la versión instalada.
 *   5. Escribe en una carpeta temporal e instala con el instalador de carpeta
 *      existente (reutiliza toda su validación); limpia el temporal.
 *
 * Sin llave pública, sin firma o firma inválida ⇒ no se instala.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { ExtensionError, parsearManifest, idParaManifest } = require("./installer");

const LIMITES = Object.freeze({
  manifestBytes: 64 * 1024,
  archivoBytes: 2 * 1024 * 1024,
  totalBytes: 10 * 1024 * 1024,
  maxArchivos: 500,
  maxRuta: 200,
  detalleBytes: 1024 * 1024,
});

const PREFIJO_FIRMA = "juxy-ext-v1\n";
const TIMEOUT_MS = 10_000;

function sha256Hex(dato) {
  return crypto.createHash("sha256").update(dato).digest("hex");
}

function origenDe(url) {
  try {
    return new URL(String(url)).origin;
  } catch {
    return null;
  }
}

/** El id del catálogo no puede contener separadores de ruta ni segmentos `.`/`..`. */
function validarId(id) {
  const valor = String(id ?? "").trim();
  if (!valor) throw new ExtensionError("id_invalido", "ID de extensión vacío.");
  if (valor.length > 128) throw new ExtensionError("id_invalido", "ID de extensión demasiado largo.");
  if (/[\u0000-\u001f\u007f]/.test(valor) || valor.includes("\0")) {
    throw new ExtensionError("id_invalido", "ID de extensión con caracteres de control.");
  }
  if (valor.includes("/") || valor.includes("\\")) {
    throw new ExtensionError("id_invalido", "ID de extensión con separadores de ruta.");
  }
  if (valor === "." || valor === ".." || valor.includes("..")) {
    throw new ExtensionError("id_invalido", "ID de extensión con segmentos no permitidos.");
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(valor)) {
    throw new ExtensionError("id_invalido", "ID de extensión con caracteres no permitidos.");
  }
  return valor;
}

/** Ruta relativa dentro del paquete: sin `..`, sin `\`, sin absolutas ni esquema. */
function validarRutaRemota(ruta) {
  const valor = String(ruta ?? "").trim();
  if (!valor) throw new ExtensionError("archivo_invalido", "Ruta de archivo vacía.");
  if (valor.length > LIMITES.maxRuta) {
    throw new ExtensionError("archivo_invalido", `Ruta de archivo supera ${LIMITES.maxRuta} caracteres.`);
  }
  if (/[\u0000-\u001f\u007f]/.test(valor) || valor.includes("\0")) {
    throw new ExtensionError("archivo_invalido", "Ruta de archivo con caracteres de control.");
  }
  if (valor.includes("\\")) throw new ExtensionError("archivo_invalido", "La ruta debe usar / como separador.");
  if (valor.includes("://") || valor.startsWith("/") || valor.startsWith("//") || /^[a-zA-Z]:/.test(valor)) {
    throw new ExtensionError("archivo_invalido", "La ruta debe ser relativa dentro de la extensión.");
  }
  const segmentos = valor.split("/");
  if (segmentos.some((s) => !s || s === "." || s === "..")) {
    throw new ExtensionError("archivo_invalido", "La ruta contiene segmentos vacíos, . o ..");
  }
  return valor;
}

/** Solo https; http únicamente para localhost (desarrollo). */
function origenPermitido(baseUrl) {
  let u;
  try {
    u = new URL(String(baseUrl));
  } catch {
    throw new ExtensionError("base_invalida", "URL base del catálogo inválida.");
  }
  if (u.protocol === "https:") return u.origin;
  if (u.protocol === "http:") {
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return u.origin;
  }
  throw new ExtensionError("protocolo_inseguro", "Solo se admite https (http solo para localhost).");
}

function compararVersiones(a, b) {
  const numeros = (v) => String(v).split(/[-+]/)[0].split(".").map((n) => parseInt(n, 10) || 0);
  const na = numeros(a);
  const nb = numeros(b);
  const largo = Math.max(na.length, nb.length);
  for (let i = 0; i < largo; i += 1) {
    const x = na[i] || 0;
    const y = nb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  const preA = String(a).includes("-");
  const preB = String(b).includes("-");
  if (preA && !preB) return -1;
  if (!preA && preB) return 1;
  return 0;
}

function digestDeArchivos(archivos) {
  const lineas = [...archivos]
    .sort((x, y) => (x.ruta < y.ruta ? -1 : x.ruta > y.ruta ? 1 : 0))
    .map((x) => `${x.ruta}:${x.sha256}\n`)
    .join("");
  return sha256Hex(Buffer.from(lineas, "utf8"));
}

function verificarFirma({ id, version, digest, firmaValor, publicKeyPem }) {
  const firma = String(firmaValor ?? "").trim();
  if (!firma) throw new ExtensionError("sin_firma", "El paquete no tiene firma; no se instala.");
  let clavePublica;
  try {
    clavePublica = crypto.createPublicKey({ key: publicKeyPem, format: "pem" });
  } catch {
    throw new ExtensionError("llave_publica_invalida", "La llave pública configurada no es una llave PEM válida.");
  }
  const mensaje = Buffer.from(`${PREFIJO_FIRMA}${id}\n${version}\n${digest}\n`, "utf8");
  let valida = false;
  try {
    valida = crypto.verify(null, mensaje, clavePublica, Buffer.from(firma, "base64"));
  } catch {
    valida = false;
  }
  if (!valida) throw new ExtensionError("firma_invalida", "La firma Ed25519 no verifica para este contenido.");
}

function crearInstaladorRemoto({ baseUrl, publicKeyPem, fetchFn = globalThis.fetch, installer, tempDir = os.tmpdir(), timeoutMs = TIMEOUT_MS } = {}) {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const baseOrigin = origenPermitido(base);

  async function obtenerJson(url) {
    const respuesta = await fetchFn(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" },
    });
    if (!respuesta.ok) throw new ExtensionError("detalle_descarga", `No se pudo obtener el detalle (HTTP ${respuesta.status}).`);
    if (origenDe(respuesta.url ?? url) !== baseOrigin) {
      throw new ExtensionError("redireccion_no_permitida", "Redirección a otro origen al obtener el detalle.");
    }
    const texto = await respuesta.text();
    if (texto.length > LIMITES.detalleBytes) {
      throw new ExtensionError("detalle_descarga", "Respuesta del detalle demasiado grande.");
    }
    let crudo;
    try {
      crudo = JSON.parse(texto);
    } catch {
      throw new ExtensionError("detalle_json", "El detalle no es JSON válido.");
    }
    return crudo;
  }

  async function descargarArchivo(id, ruta) {
    const segmentos = ruta.split("/").map((s) => encodeURIComponent(s)).join("/");
    const url = `${base}/extensions/${encodeURIComponent(id)}/files/${segmentos}`;
    const respuesta = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!respuesta.ok) throw new ExtensionError("archivo_descarga", `No se pudo descargar ${ruta} (HTTP ${respuesta.status}).`);
    if (origenDe(respuesta.url ?? url) !== baseOrigin) {
      throw new ExtensionError("redireccion_no_permitida", `Redirección a otro origen al descargar ${ruta}.`);
    }
    return Buffer.from(await respuesta.arrayBuffer());
  }

  function normalizarArchivo(archivo) {
    if (!archivo || typeof archivo !== "object" || Array.isArray(archivo)) {
      throw new ExtensionError("detalle_invalido", "Entrada de archivo inválida en el detalle.");
    }
    const ruta = validarRutaRemota(archivo.ruta);
    const bytes = Number(archivo.bytes);
    if (!Number.isInteger(bytes) || bytes < 0) {
      throw new ExtensionError("detalle_invalido", `Bytes inválidos para ${ruta}.`);
    }
    if (bytes > LIMITES.archivoBytes) {
      throw new ExtensionError("archivo_grande", `${ruta} supera ${LIMITES.archivoBytes} bytes.`);
    }
    const sha256 = String(archivo.sha256 ?? "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) {
      throw new ExtensionError("detalle_invalido", `sha256 inválido para ${ruta}.`);
    }
    return { ruta, bytes, sha256 };
  }

  function normalizarDetalle(detalle, id) {
    if (!detalle || typeof detalle !== "object" || Array.isArray(detalle)) {
      throw new ExtensionError("detalle_invalido", "El detalle del catálogo no es un objeto.");
    }
    const detalleId = String(detalle.id ?? "").trim();
    if (detalleId !== id) throw new ExtensionError("id_no_coincide", "El id del detalle no coincide con el solicitado.");
    const version = String(detalle.version ?? "").trim();
    if (!version) throw new ExtensionError("detalle_invalido", "El detalle no trae version.");
    if (!Array.isArray(detalle.archivos) || detalle.archivos.length === 0) {
      throw new ExtensionError("detalle_invalido", "El detalle no lista archivos.");
    }
    if (detalle.archivos.length > LIMITES.maxArchivos) {
      throw new ExtensionError("demasiados_archivos", `El detalle lista más de ${LIMITES.maxArchivos} archivos.`);
    }
    return {
      id,
      version,
      nombre: String(detalle.nombre ?? detalle.name ?? "").trim(),
      descripcion: String(detalle.descripcion ?? detalle.description ?? "").trim(),
      autor: String(detalle.autor ?? detalle.author ?? "").trim(),
      permisos: Array.isArray(detalle.permisos) ? detalle.permisos.filter((p) => typeof p === "string" && p.trim()) : [],
      archivos: detalle.archivos.map(normalizarArchivo),
      firma: detalle.firma,
    };
  }

  async function obtenerDetalle(id) {
    const idValido = validarId(id);
    const crudo = await obtenerJson(`${base}/extensions/${encodeURIComponent(idValido)}`);
    return normalizarDetalle(crudo, idValido);
  }

  async function instalar(id, { detalle: detalleDado } = {}) {
    const idValido = validarId(id);
    if (!installer) throw new ExtensionError("sin_instalador", "No hay instalador de extensiones disponible.");
    if (!publicKeyPem || typeof publicKeyPem !== "string" || !publicKeyPem.trim()) {
      throw new ExtensionError("sin_llave_publica", "No hay llave pública configurada para verificar extensiones del catálogo.");
    }
    const detalle = detalleDado ? normalizarDetalle(detalleDado, idValido) : await obtenerDetalle(idValido);

    const porRuta = new Map();
    let total = 0;
    for (const archivo of detalle.archivos) {
      if (porRuta.has(archivo.ruta)) {
        throw new ExtensionError("detalle_invalido", `Ruta duplicada en el detalle: ${archivo.ruta}.`);
      }
      const buffer = await descargarArchivo(idValido, archivo.ruta);
      if (buffer.length !== archivo.bytes) {
        throw new ExtensionError("archivo_bytes", `${archivo.ruta}: ${buffer.length} bytes descargados, se esperaban ${archivo.bytes}.`);
      }
      const sha = sha256Hex(buffer);
      if (sha !== archivo.sha256) {
        throw new ExtensionError("archivo_sha256", `${archivo.ruta}: el sha256 no coincide.`);
      }
      total += buffer.length;
      if (total > LIMITES.totalBytes) {
        throw new ExtensionError("total_grande", `El paquete supera ${LIMITES.totalBytes} bytes en total.`);
      }
      porRuta.set(archivo.ruta, { ...archivo, buffer });
    }

    const manifestBuffer = porRuta.get("manifest.json")?.buffer;
    if (!manifestBuffer) throw new ExtensionError("manifest_faltante", "El paquete no incluye manifest.json.");

    const manifest = parsearManifest(manifestBuffer, LIMITES);
    if (manifest.version !== detalle.version) {
      throw new ExtensionError(
        "version_no_coincide",
        `La version firmada (${detalle.version}) no coincide con manifest.json (${manifest.version}).`,
      );
    }

    const idInterno = idParaManifest(manifest);
    const instalada = installer.store?.get?.(idInterno);
    if (instalada && compararVersiones(instalada.version, manifest.version) > 0) {
      throw new ExtensionError(
        "downgrade",
        `La versión instalada (${instalada.version}) es más reciente que la del catálogo (${manifest.version}).`,
      );
    }

    const digest = digestDeArchivos(detalle.archivos);
    verificarFirma({
      id: detalle.id,
      version: detalle.version,
      digest,
      firmaValor: detalle.firma?.valor,
      publicKeyPem,
    });

    const temporal = fs.mkdtempSync(path.join(tempDir, "juxy-catalogo-"));
    try {
      for (const [ruta, archivo] of porRuta) {
        const objetivo = path.join(temporal, ...ruta.split("/"));
        fs.mkdirSync(path.dirname(objetivo), { recursive: true });
        fs.writeFileSync(objetivo, archivo.buffer);
      }
      return installer.instalarDesdeCarpeta(temporal);
    } finally {
      fs.rmSync(temporal, { recursive: true, force: true });
    }
  }

  return { obtenerDetalle, instalar };
}

module.exports = {
  LIMITES,
  PREFIJO_FIRMA,
  crearInstaladorRemoto,
  validarId,
  validarRutaRemota,
  compararVersiones,
  digestDeArchivos,
  verificarFirma,
  sha256Hex,
};
