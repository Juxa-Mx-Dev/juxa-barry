"use strict";

/**
 * Instalador local de extensiones Barry.
 * Valida manifest -> inventaría con límites -> copia/extrae a staging ->
 * valida archivos declarados -> reemplaza carpeta final -> guarda metadatos.
 * Nunca hace require() ni eval() del código de la extensión en main.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { validarManifest, validarRutaRelativa, MAX } = require("./manifest");
const { leerEntradasZip, detectarPrefijo, extraerEntradasA, ZipError } = require("./zip");
const { PATRON_ID } = require("./store");

const LIMITES = Object.freeze({
  manifestBytes: MAX.manifestBytes,
  maxArchivos: 500,
  maxTotalBytes: 10 * 1024 * 1024,
  maxFileBytes: 2 * 1024 * 1024,
  maxProfundidad: 8,
  maxZipComprimido: 20 * 1024 * 1024,
  maxEntradas: 500,
});

const DIRECTORIOS_PROHIBIDOS = new Set([".git", ".svn", ".hg", ".ssh"]);
const ARCHIVOS_SENSIBLES = [
  /^\.env$/i,
  /^\.env\.(?!example$).+$/i,
  /^\.npmrc$/i,
  /^\.netrc$/i,
  /^\.pgpass$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.|$)/i,
  /\.(?:pem|key|p12|pfx|jks|keystore)$/i,
];
const ARCHIVOS_IGNORADOS = new Set([".DS_Store", "Thumbs.db"]);

class ExtensionError extends Error {
  constructor(codigo, mensaje, errores = []) {
    super(mensaje);
    this.name = "ExtensionError";
    this.codigo = codigo;
    this.errores = Array.isArray(errores) ? errores : [];
  }
}

function esIgnorable(nombre) {
  return ARCHIVOS_IGNORADOS.has(path.basename(nombre));
}

function validarRutaPermitida(ruta) {
  const segmentos = String(ruta).split("/");
  for (const segmento of segmentos.slice(0, -1)) {
    if (DIRECTORIOS_PROHIBIDOS.has(segmento.toLowerCase())) {
      throw new ExtensionError("carpeta_no_permitida", `Carpeta no permitida en la extensión: ${segmento}.`);
    }
  }
  const base = segmentos[segmentos.length - 1] || "";
  if (DIRECTORIOS_PROHIBIDOS.has(base.toLowerCase())) {
    throw new ExtensionError("carpeta_no_permitida", `Nombre reservado no permitido en la extensión: ${base}.`);
  }
  if (ARCHIVOS_SENSIBLES.some((patron) => patron.test(base))) {
    throw new ExtensionError("archivo_sensible", `Archivo sensible no permitido en la extensión: ${base}.`);
  }
}

function slug(value) {
  const normalizado = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return normalizado || "extension";
}

function idParaManifest(manifest) {
  const hash = crypto.createHash("sha256").update(String(manifest?.name || "")).digest("hex").slice(0, 8);
  return `ext_${slug(manifest?.name)}-${hash}`;
}

function parsearManifest(buffer, limites) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(String(buffer || ""), "utf8");
  if (buffer.length > limites.manifestBytes) {
    throw new ExtensionError("manifest_grande", `manifest.json supera ${limites.manifestBytes} bytes.`);
  }
  let crudo;
  try {
    crudo = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new ExtensionError("manifest_json", "manifest.json no es JSON válido.");
  }
  const resultado = validarManifest(crudo);
  if (!resultado.ok) throw new ExtensionError("manifest_invalido", "manifest.json fue rechazado.", resultado.errores);
  return resultado.manifest;
}

function inventariarCarpeta(origen, limites) {
  const archivos = new Map();
  let total = 0;
  function visitar(directorio, profundidad) {
    if (profundidad > limites.maxProfundidad) {
      throw new ExtensionError("carpeta_profunda", `La carpeta supera la profundidad máxima de ${limites.maxProfundidad}.`);
    }
    for (const entrada of fs.readdirSync(directorio, { withFileTypes: true })) {
      const absoluto = path.join(directorio, entrada.name);
      const relativo = path.relative(origen, absoluto).split(path.sep).join("/");
      if (entrada.isSymbolicLink()) {
        throw new ExtensionError("symlink_no_permitido", `Symlink no permitido: ${relativo}.`);
      }
      if (entrada.isDirectory()) {
        if (DIRECTORIOS_PROHIBIDOS.has(entrada.name.toLowerCase())) {
          throw new ExtensionError("carpeta_no_permitida", `Carpeta no permitida: ${relativo}.`);
        }
        visitar(absoluto, profundidad + 1);
        continue;
      }
      if (!entrada.isFile()) throw new ExtensionError("archivo_especial", `Archivo especial no permitido: ${relativo}.`);
      if (esIgnorable(relativo)) continue;
      validarRutaPermitida(relativo);
      const info = fs.lstatSync(absoluto);
      if (info.isSymbolicLink() || !info.isFile()) {
        throw new ExtensionError("symlink_no_permitido", `Archivo no regular o symlink: ${relativo}.`);
      }
      if (info.size > limites.maxFileBytes) {
        throw new ExtensionError("archivo_grande", `${relativo} supera ${limites.maxFileBytes} bytes.`);
      }
      archivos.set(relativo, { absoluto, tamano: info.size });
      total += info.size;
      if (archivos.size > limites.maxArchivos) {
        throw new ExtensionError("demasiados_archivos", `La extensión supera ${limites.maxArchivos} archivos.`);
      }
      if (total > limites.maxTotalBytes) {
        throw new ExtensionError("total_grande", `La extensión supera ${limites.maxTotalBytes} bytes en total.`);
      }
    }
  }
  visitar(origen, 0);
  return { archivos, total };
}

function validarArchivosDeclarados(manifest, obtener, limites = LIMITES) {
  const declarados = new Set();
  for (const script of manifest.contentScripts) {
    for (const ruta of [...script.js, ...script.css]) declarados.add(ruta);
  }
  if (manifest.action?.defaultIcon) declarados.add(manifest.action.defaultIcon);
  for (const ruta of declarados) {
    const info = obtener(ruta);
    if (!info) throw new ExtensionError("archivo_faltante", `El manifest declara un archivo que no existe: ${ruta}.`);
    if (info.tamano > limites.maxFileBytes) {
      throw new ExtensionError("archivo_grande", `${ruta} supera ${limites.maxFileBytes} bytes.`);
    }
  }
}

function copiarInventario(origen, destino, inventario) {
  for (const [relativo, info] of inventario.archivos) {
    const objetivo = path.join(destino, ...relativo.split("/"));
    fs.mkdirSync(path.dirname(objetivo), { recursive: true });
    fs.copyFileSync(info.absoluto, objetivo);
  }
}

function estaDentro(base, ruta) {
  const relativo = path.relative(path.resolve(base), path.resolve(ruta));
  return relativo === "" || (!relativo.startsWith("..") && !path.isAbsolute(relativo));
}

function validarEntradasZipPermitidas(entradas, prefijo) {
  for (const entrada of entradas) {
    let relativo = entrada.nombre;
    if (prefijo) {
      if (!relativo.startsWith(prefijo)) {
        throw new ExtensionError("zip_fuera_raiz", `Entrada fuera de la raíz del ZIP: ${entrada.nombre}.`);
      }
      relativo = relativo.slice(prefijo.length);
    }
    if (!relativo || entrada.directorio || esIgnorable(relativo)) continue;
    validarRutaPermitida(relativo);
  }
}

class ExtensionInstaller {
  constructor({ filesRoot, store, limites = {} } = {}) {
    if (!filesRoot) throw new Error("ExtensionInstaller requiere filesRoot");
    if (!store) throw new Error("ExtensionInstaller requiere store");
    this.filesRoot = path.resolve(filesRoot);
    fs.mkdirSync(this.filesRoot, { recursive: true });
    this.filesRoot = fs.realpathSync(this.filesRoot);
    this.store = store;
    this.limites = { ...LIMITES, ...limites };
  }

  rutaExtension(id) {
    if (typeof id !== "string" || !PATRON_ID.test(id)) throw new ExtensionError("id_invalido", "ID de extensión inválido.");
    return path.join(this.filesRoot, id);
  }

  leerManifestDeCarpeta(origen) {
    const stat = fs.lstatSync(origen);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new ExtensionError("origen_no_carpeta", "El origen debe ser una carpeta real, no un symlink.");
    }
    const rutaManifest = path.join(origen, "manifest.json");
    let info;
    try {
      info = fs.lstatSync(rutaManifest);
    } catch {
      throw new ExtensionError("manifest_faltante", "La carpeta no contiene manifest.json.");
    }
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new ExtensionError("manifest_invalido", "manifest.json debe ser un archivo regular.");
    }
    if (info.size > this.limites.manifestBytes) {
      throw new ExtensionError("manifest_grande", `manifest.json supera ${this.limites.manifestBytes} bytes.`);
    }
    return parsearManifest(fs.readFileSync(rutaManifest), this.limites);
  }

  leerManifestDeZip(buffer) {
    if (!Buffer.isBuffer(buffer)) throw new ExtensionError("zip_tipo", "El ZIP debe ser un Buffer.");
    if (buffer.length > this.limites.maxZipComprimido) {
      throw new ExtensionError("zip_grande", `El ZIP supera ${this.limites.maxZipComprimido} bytes.`);
    }
    let entradas;
    try {
      entradas = leerEntradasZip(buffer, {
        maxEntradas: this.limites.maxEntradas,
        maxTotalBytes: this.limites.maxTotalBytes,
        maxFileBytes: this.limites.maxFileBytes,
      });
    } catch (error) {
      if (error instanceof ZipError) throw new ExtensionError(error.codigo, error.message);
      throw error;
    }
    let prefijo;
    try {
      prefijo = detectarPrefijo(entradas);
    } catch (error) {
      if (error instanceof ZipError) throw new ExtensionError(error.codigo, error.message);
      throw error;
    }
    const nombreManifest = `${prefijo}manifest.json`;
    const entrada = entradas.find((item) => item.nombre === nombreManifest && !item.directorio);
    if (!entrada) throw new ExtensionError("manifest_faltante", "El ZIP no contiene manifest.json en la raíz.");
    const manifest = parsearManifest(entrada.datos, this.limites);
    validarEntradasZipPermitidas(entradas, prefijo);
    const porRuta = new Map();
    for (const item of entradas) {
      if (item.directorio) continue;
      const relativo = prefijo ? item.nombre.slice(prefijo.length) : item.nombre;
      if (!relativo || esIgnorable(relativo)) continue;
      porRuta.set(relativo, item);
    }
    validarArchivosDeclarados(
      manifest,
      (ruta) => {
        const item = porRuta.get(ruta);
        return item ? { tamano: item.tamano } : null;
      },
      this.limites,
    );
    return { manifest, entradas, prefijo };
  }

  crearStaging(id) {
    fs.mkdirSync(this.filesRoot, { recursive: true });
    const sufijo = crypto.randomBytes(6).toString("hex");
    const staging = path.join(this.filesRoot, `.staging-${id}-${Date.now()}-${sufijo}`);
    fs.mkdirSync(staging, { recursive: true });
    return staging;
  }

  confirmar(id, staging, registro) {
    const final = this.rutaExtension(id);
    const backup = `${final}.old-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const teniaAnterior = fs.existsSync(final);
    if (teniaAnterior) fs.renameSync(final, backup);
    try {
      fs.renameSync(staging, final);
      const guardado = this.store.install({ ...registro, id, enabled: registro.enabled !== false });
      if (teniaAnterior) fs.rmSync(backup, { recursive: true, force: true });
      return guardado;
    } catch (error) {
      try {
        if (fs.existsSync(final)) fs.rmSync(final, { recursive: true, force: true });
        if (teniaAnterior && fs.existsSync(backup)) fs.renameSync(backup, final);
      } catch {
        /* rollback best-effort */
      }
      throw error;
    }
  }

  instalarDesdeCarpeta(origen, { source = "folder" } = {}) {
    let fuente = path.resolve(String(origen || ""));
    let stat;
    try {
      stat = fs.lstatSync(fuente);
    } catch {
      throw new ExtensionError("origen_inexistente", "La carpeta de origen no existe.");
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new ExtensionError("origen_no_carpeta", "El origen debe ser una carpeta real, no un symlink.");
    }
    fuente = fs.realpathSync(fuente);
    if (estaDentro(this.filesRoot, fuente) || estaDentro(fuente, this.filesRoot)) {
      throw new ExtensionError(
        "origen_gestionado",
        "No se puede instalar una carpeta que contiene o está dentro de userData/extensions.",
      );
    }
    const manifest = this.leerManifestDeCarpeta(fuente);
    const id = idParaManifest(manifest);
    const inventario = inventariarCarpeta(fuente, this.limites);
    validarArchivosDeclarados(
      manifest,
      (ruta) => {
        const info = inventario.archivos.get(ruta);
        return info ? { tamano: info.tamano } : null;
      },
      this.limites,
    );
    const staging = this.crearStaging(id);
    try {
      copiarInventario(fuente, staging, inventario);
      const existente = this.store.get(id);
      return this.confirmar(id, staging, {
        ...manifest,
        source: source === "zip" ? "zip" : "folder",
        enabled: existente ? existente.enabled : true,
      });
    } catch (error) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw error;
    }
  }

  instalarDesdeZip(buffer, { source = "zip" } = {}) {
    const { manifest, entradas, prefijo } = this.leerManifestDeZip(buffer);
    const id = idParaManifest(manifest);
    const staging = this.crearStaging(id);
    try {
      extraerEntradasA(entradas, staging, { prefijo });
      const existente = this.store.get(id);
      return this.confirmar(id, staging, {
        ...manifest,
        source: source === "folder" ? "folder" : "zip",
        enabled: existente ? existente.enabled : true,
      });
    } catch (error) {
      fs.rmSync(staging, { recursive: true, force: true });
      if (error instanceof ZipError) throw new ExtensionError(error.codigo, error.message);
      throw error;
    }
  }

  desinstalar(id) {
    const eliminado = this.store.remove(id);
    if (!eliminado) throw new ExtensionError("extension_inexistente", "La extensión no está instalada.");
    let warning = null;
    try {
      fs.rmSync(this.rutaExtension(id), { recursive: true, force: true });
    } catch (error) {
      warning = `No se pudieron borrar todos los archivos: ${String(error?.message || error)}`;
    }
    return { ok: true, extension: eliminado, warning };
  }

  leerArchivo(id, relativo, { maxBytes = LIMITES.maxFileBytes } = {}) {
    const validado = validarRutaRelativa(relativo, "archivo", null);
    if (!validado.ok) throw new ExtensionError("archivo_invalido", validado.error.mensaje);
    validarRutaPermitida(validado.ruta);
    let base;
    try {
      const carpeta = this.rutaExtension(id);
      if (fs.lstatSync(carpeta).isSymbolicLink()) {
        throw new ExtensionError("extension_invalida", "La carpeta de la extensión es un symlink.");
      }
      base = fs.realpathSync(carpeta);
      if (!estaDentro(this.filesRoot, base)) {
        throw new ExtensionError("extension_fuera", "La extensión resuelve fuera de userData/extensions.");
      }
    } catch (error) {
      if (error instanceof ExtensionError) throw error;
      throw new ExtensionError("extension_inexistente", "La carpeta de la extensión no existe.");
    }
    const candidato = path.resolve(base, ...validado.ruta.split("/"));
    let real;
    try {
      real = fs.realpathSync(candidato);
    } catch {
      throw new ExtensionError("archivo_faltante", `No existe el archivo declarado: ${validado.ruta}.`);
    }
    if (!estaDentro(base, real)) throw new ExtensionError("archivo_fuera", "El archivo resuelve fuera de la extensión.");
    const info = fs.lstatSync(candidato);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new ExtensionError("archivo_invalido", `El archivo no es regular: ${validado.ruta}.`);
    }
    if (info.size > maxBytes) throw new ExtensionError("archivo_grande", `${validado.ruta} supera ${maxBytes} bytes.`);
    return fs.readFileSync(candidato, "utf8");
  }
}

module.exports = {
  LIMITES,
  ExtensionError,
  ExtensionInstaller,
  idParaManifest,
  parsearManifest,
  inventariarCarpeta,
  slug,
};
