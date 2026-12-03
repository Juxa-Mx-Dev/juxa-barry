"use strict";

/**
 * Manager de extensiones locales de Barry.
 *
 * - Instala desde carpeta o ZIP validando `manifest.json` antes de copiar.
 * - Carga/descarga con el runtime real de Chromium (`session.loadExtension` /
 *   `session.removeExtension`), inyectado como adapter para poder probarlo.
 * - Persiste la decisión del usuario por perfil. Si Chromium rechaza una
 *   extensión, el estado queda en error honesto con el mensaje y se puede
 *   reintentar; no se simula que está activa.
 * - Sin tienda, sin descargas remotas, sin auto-actualización y sin ejecutar
 *   código de la extensión fuera del runtime del navegador.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { validarManifest, MAX_MANIFEST_BYTES } = require("./extension-manifest");
const { leerZip } = require("./extension-zip");
const { ExtensionStore } = require("./extension-store");

const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const MAX_COPIA_ARCHIVOS = 5000;
const MAX_COPIA_BYTES = 100 * 1024 * 1024;
const BASURA = new Set([".DS_Store", "Thumbs.db"]);
const CARPETAS_BASURA = new Set(["__MACOSX"]);
// Un paquete de extensión no debe arrastrar credenciales del desarrollador.
const ARCHIVOS_SENSIBLES = [
  /^\.env$/i,
  /^\.env\.(?!example$).+$/i,
  /^\.npmrc$/i,
  /^\.netrc$/i,
  /\.(?:pem|key|p12|pfx|jks|keystore)$/i,
];

function esArchivoSensible(nombre) {
  const base = String(nombre || "").split("/").pop();
  return ARCHIVOS_SENSIBLES.some((patron) => patron.test(base));
}

function mensajeError(error) {
  const texto = String(error?.message || error || "error_desconocido").replace(/\s+/g, " ").trim();
  return texto.length <= 400 ? texto : `${texto.slice(0, 399)}…`;
}

function slug(texto) {
  const limpio = String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return limpio || "extension";
}

function dentroDe(raiz, candidato) {
  const relativo = path.relative(path.resolve(raiz), path.resolve(candidato));
  return relativo === "" || (!relativo.startsWith("..") && !path.isAbsolute(relativo));
}

function esArchivo(ruta) {
  try {
    return fs.lstatSync(ruta).isFile();
  } catch {
    return false;
  }
}

function esDirectorio(ruta) {
  try {
    return fs.lstatSync(ruta).isDirectory();
  } catch {
    return false;
  }
}

function esBasura(nombre) {
  return BASURA.has(nombre) || CARPETAS_BASURA.has(nombre);
}

/**
 * Encuentra la raíz real de una extensión: manifest.json en la carpeta o en
 * exactamente una subcarpeta (caso típico de ZIP con carpeta contenedora).
 */
function encontrarRaizExtension(directorio) {
  if (!esDirectorio(directorio)) return null;
  if (esArchivo(path.join(directorio, "manifest.json"))) return directorio;
  let candidatas = [];
  try {
    candidatas = fs
      .readdirSync(directorio, { withFileTypes: true })
      .filter((item) => item.isDirectory() && !esBasura(item.name))
      .map((item) => path.join(directorio, item.name))
      .filter((ruta) => esArchivo(path.join(ruta, "manifest.json")));
  } catch {
    return null;
  }
  return candidatas.length === 1 ? candidatas[0] : null;
}

function leerManifestDe(directorio) {
  const ruta = path.join(directorio, "manifest.json");
  let stat;
  try {
    stat = fs.statSync(ruta);
  } catch {
    return { ok: false, errors: ["manifest_no_encontrado"], warnings: [], manifest: null };
  }
  if (!stat.isFile() || stat.size > MAX_MANIFEST_BYTES) {
    return { ok: false, errors: ["manifest_demasiado_grande"], warnings: [], manifest: null };
  }
  let crudo;
  try {
    crudo = JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch {
    return { ok: false, errors: ["manifest_json_invalido"], warnings: [], manifest: null };
  }
  return validarManifest(crudo);
}

function copiarDirectorioSeguro(origen, destino) {
  let archivos = 0;
  let bytes = 0;
  const visitar = (src, dst) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const item of fs.readdirSync(src, { withFileTypes: true })) {
      if (esBasura(item.name)) continue;
      if (esArchivoSensible(item.name)) {
        throw new Error(`extension_archivo_sensible:${item.name}`);
      }
      const desde = path.join(src, item.name);
      const hacia = path.join(dst, item.name);
      const stat = fs.lstatSync(desde);
      if (stat.isSymbolicLink()) continue; // no se siguen enlaces fuera de la extensión
      if (stat.isDirectory()) {
        visitar(desde, hacia);
        continue;
      }
      if (!stat.isFile()) continue;
      archivos += 1;
      bytes += stat.size;
      if (archivos > MAX_COPIA_ARCHIVOS) throw new Error("extension_demasiados_archivos");
      if (bytes > MAX_COPIA_BYTES) throw new Error("extension_demasiado_grande");
      fs.copyFileSync(desde, hacia);
    }
  };
  visitar(origen, destino);
  return { archivos, bytes };
}

function extraerEntradasSeguro(entradas, destino) {
  const raiz = path.resolve(destino);
  let bytes = 0;
  for (const entrada of entradas) {
    if (entrada.name.split("/").some((parte) => CARPETAS_BASURA.has(parte))) continue;
    if (BASURA.has(entrada.name.split("/").pop())) continue;
    if (esArchivoSensible(entrada.name)) throw new Error("zip_archivo_sensible");
    const objetivo = path.resolve(raiz, entrada.name);
    if (!dentroDe(raiz, objetivo) || objetivo === raiz) throw new Error("zip_ruta_insegura");
    if (entrada.directory) {
      fs.mkdirSync(objetivo, { recursive: true });
      continue;
    }
    bytes += entrada.data.length;
    if (bytes > MAX_COPIA_BYTES) throw new Error("extension_demasiado_grande");
    fs.mkdirSync(path.dirname(objetivo), { recursive: true });
    fs.writeFileSync(objetivo, entrada.data, { mode: 0o644 });
  }
}

function fallo(codigo, extra = {}) {
  return { ok: false, error: codigo, ...extra };
}

function extensionDesdeSesion(ext) {
  const manifest = ext?.manifest && typeof ext.manifest === "object" ? ext.manifest : {};
  return {
    id: ext?.id || null,
    name: String(ext?.name || manifest.name || "Extensión sin nombre"),
    version: String(ext?.version || manifest.version || "0.0.0"),
    description: String(manifest.description || ""),
    manifestVersion: Number(manifest.manifest_version) === 2 ? 2 : 3,
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [],
    hostPermissions: Array.isArray(manifest.host_permissions)
      ? manifest.host_permissions.map(String)
      : [],
    warnings: [],
  };
}

class ExtensionManager {
  /**
   * @param {{
   *   rootDir: string,
   *   store: ExtensionStore,
   *   adapter: {loadExtension: Function, removeExtension: Function, getAllExtensions: Function},
   *   now?: () => number,
   * }} opciones
   */
  constructor({ rootDir, store, adapter, now = () => Date.now() }) {
    if (!rootDir) throw new Error("ExtensionManager requiere rootDir");
    if (!store) throw new Error("ExtensionManager requiere store");
    if (!adapter || typeof adapter.loadExtension !== "function") {
      throw new Error("ExtensionManager requiere adapter.loadExtension");
    }
    this.rootDir = path.resolve(rootDir);
    this.store = store;
    this.adapter = adapter;
    this.now = typeof now === "function" ? now : () => Date.now();
  }

  cargadas() {
    try {
      const lista = this.adapter.getAllExtensions();
      return Array.isArray(lista) ? lista : [];
    } catch {
      return [];
    }
  }

  cargadaPara(entrada, directorio) {
    const cargadas = this.cargadas();
    if (entrada?.id) {
      const porId = cargadas.find((ext) => ext?.id === entrada.id);
      if (porId) return porId;
    }
    const absoluto = path.resolve(directorio);
    return cargadas.find((ext) => ext?.path && path.resolve(ext.path) === absoluto) || null;
  }

  publica(entrada, cargadas = this.cargadas()) {
    const directorio = path.join(this.rootDir, entrada.dirName);
    const ext =
      (entrada.id && cargadas.find((item) => item?.id === entrada.id)) ||
      cargadas.find((item) => item?.path && path.resolve(item.path) === path.resolve(directorio)) ||
      null;
    const activa = Boolean(ext);
    const status = activa ? "active" : entrada.enabled ? "error" : "disabled";
    return {
      key: entrada.key,
      id: ext?.id || entrada.id || null,
      dirName: entrada.dirName,
      name: ext?.name || entrada.name,
      version: ext?.version || entrada.version,
      description: entrada.description,
      manifestVersion: entrada.manifestVersion,
      permissions: [...entrada.permissions],
      hostPermissions: [...entrada.hostPermissions],
      warnings: [...entrada.warnings],
      enabled: entrada.enabled,
      loaded: activa,
      managed: true,
      status,
      error: status === "error" ? entrada.lastError || "No cargada en esta sesión." : null,
      installedAt: entrada.installedAt,
      source: entrada.source,
    };
  }

  publicaExterna(ext) {
    const datos = extensionDesdeSesion(ext);
    return {
      key: null,
      ...datos,
      enabled: true,
      loaded: true,
      managed: false,
      status: "external",
      error: null,
      installedAt: null,
      source: "external",
    };
  }

  list() {
    const cargadas = this.cargadas();
    const extendidas = this.store.list().map((entrada) => this.publica(entrada, cargadas));
    const rutasGestionadas = new Set(
      this.store.list().map((entrada) => path.resolve(this.rootDir, entrada.dirName)),
    );
    const idsGestionados = new Set(extendidas.map((entrada) => entrada.id).filter(Boolean));
    const externas = cargadas
      .filter((ext) => {
        if (ext?.id && idsGestionados.has(ext.id)) return false;
        if (ext?.path && rutasGestionadas.has(path.resolve(ext.path))) return false;
        return true;
      })
      .map((ext) => this.publicaExterna(ext));
    const todas = [...extendidas, ...externas].sort((a, b) => {
      const orden = { active: 0, external: 1, error: 2, disabled: 3 };
      const delta = (orden[a.status] ?? 9) - (orden[b.status] ?? 9);
      return delta || a.name.localeCompare(b.name, "es");
    });
    return {
      ok: true,
      empty: todas.length === 0,
      active: todas.filter((entrada) => entrada.loaded).length,
      extensions: todas,
    };
  }

  nuevaClave(nombre) {
    const base = slug(nombre);
    for (let intento = 0; intento < 12; intento += 1) {
      const sufijo = crypto.randomBytes(3).toString("hex");
      const clave = `${base}-${sufijo}`;
      if (!fs.existsSync(path.join(this.rootDir, clave))) return clave;
    }
    throw new Error("sin_espacio_para_extension");
  }

  yaInstalada(manifest) {
    const existente = this.store.list().find(
      (entrada) => entrada.name === manifest.name && entrada.version === manifest.version,
    );
    if (!existente) return null;
    return fallo("ya_instalada", {
      detail: `${manifest.name} v${manifest.version} ya está instalada. Elimínala o desactívala antes de reinstalar.`,
      extension: this.publica(existente),
    });
  }

  async registrar({ clave, directorio, analisis, source }) {
    const ahora = new Date(this.now()).toISOString();
    let ext = null;
    let error = null;
    try {
      ext = await this.adapter.loadExtension(directorio);
    } catch (falla) {
      error = mensajeError(falla);
    }
    const entrada = this.store.upsert({
      key: clave,
      dirName: clave,
      id: ext?.id || null,
      name: ext?.name || analisis.manifest.name,
      version: ext?.version || analisis.manifest.version,
      description: analisis.manifest.description,
      manifestVersion: analisis.manifest.manifestVersion,
      permissions: analisis.manifest.permissions,
      hostPermissions: analisis.manifest.hostPermissions,
      warnings: analisis.warnings,
      enabled: true,
      installedAt: ahora,
      updatedAt: ahora,
      lastError: error,
      source,
    });
    if (error) {
      return fallo("no_se_pudo_cargar", {
        detail: error,
        warnings: analisis.warnings,
        extension: this.publica(entrada),
      });
    }
    return {
      ok: true,
      warnings: analisis.warnings,
      extension: this.publica(entrada),
    };
  }

  async installFromDirectory(origen) {
    const fuente = path.resolve(String(origen || ""));
    if (!esDirectorio(fuente)) return fallo("carpeta_no_encontrada");
    if (dentroDe(this.rootDir, fuente)) return fallo("origen_ya_gestionado");

    const raiz = encontrarRaizExtension(fuente);
    if (!raiz) return fallo("manifest_no_encontrado", { detail: "Falta manifest.json en la carpeta o en una única subcarpeta." });
    const analisis = leerManifestDe(raiz);
    if (!analisis.ok) {
      return fallo("manifest_invalido", { errors: analisis.errors, warnings: analisis.warnings });
    }
    const duplicada = this.yaInstalada(analisis.manifest);
    if (duplicada) return duplicada;

    try {
      fs.mkdirSync(this.rootDir, { recursive: true });
      const clave = this.nuevaClave(analisis.manifest.name);
      const destino = path.join(this.rootDir, clave);
      try {
        copiarDirectorioSeguro(raiz, destino);
      } catch (error) {
        fs.rmSync(destino, { recursive: true, force: true });
        throw error;
      }
      return await this.registrar({ clave, directorio: destino, analisis, source: "folder" });
    } catch (error) {
      return fallo("instalacion_fallida", { detail: mensajeError(error) });
    }
  }

  async installFromZip(rutaZip) {
    const archivo = path.resolve(String(rutaZip || ""));
    let stat;
    try {
      stat = fs.statSync(archivo);
    } catch {
      return fallo("zip_no_encontrado");
    }
    if (!stat.isFile()) return fallo("zip_no_encontrado");
    if (stat.size > MAX_ZIP_BYTES) return fallo("zip_demasiado_grande");

    let entradas;
    try {
      entradas = leerZip(fs.readFileSync(archivo));
    } catch (error) {
      return fallo("zip_invalido", { detail: mensajeError(error) });
    }

    try {
      fs.mkdirSync(this.rootDir, { recursive: true });
      const temporal = path.join(this.rootDir, `.tmp-${crypto.randomBytes(6).toString("hex")}`);
      fs.mkdirSync(temporal, { recursive: true });
      try {
        extraerEntradasSeguro(entradas, temporal);
        const raiz = encontrarRaizExtension(temporal);
        if (!raiz) {
          return fallo("manifest_no_encontrado", {
            detail: "El ZIP debe incluir manifest.json en la raíz o en una única carpeta contenedora.",
          });
        }
        const analisis = leerManifestDe(raiz);
        if (!analisis.ok) {
          return fallo("manifest_invalido", {
            errors: analisis.errors,
            warnings: analisis.warnings,
          });
        }
        const duplicada = this.yaInstalada(analisis.manifest);
        if (duplicada) return duplicada;
        const clave = this.nuevaClave(analisis.manifest.name);
        const destino = path.join(this.rootDir, clave);
        fs.renameSync(raiz, destino);
        return await this.registrar({ clave, directorio: destino, analisis, source: "zip" });
      } finally {
        fs.rmSync(temporal, { recursive: true, force: true });
      }
    } catch (error) {
      return fallo("instalacion_fallida", { detail: mensajeError(error) });
    }
  }

  async activar(entrada) {
    const directorio = path.join(this.rootDir, entrada.dirName);
    if (!esDirectorio(directorio)) {
      const actualizada = this.store.update(entrada.key, {
        lastError: "directorio_no_encontrado",
        updatedAt: new Date(this.now()).toISOString(),
      });
      return fallo("directorio_no_encontrado", {
        extension: actualizada ? this.publica(actualizada) : null,
      });
    }
    try {
      const ext = await this.adapter.loadExtension(directorio);
      const actualizada = this.store.update(entrada.key, {
        enabled: true,
        id: ext?.id || entrada.id || null,
        name: ext?.name || entrada.name,
        version: ext?.version || entrada.version,
        lastError: null,
        updatedAt: new Date(this.now()).toISOString(),
      });
      return { ok: true, extension: actualizada ? this.publica(actualizada) : null };
    } catch (error) {
      const detalle = mensajeError(error);
      const actualizada = this.store.update(entrada.key, {
        enabled: false,
        lastError: detalle,
        updatedAt: new Date(this.now()).toISOString(),
      });
      return fallo("no_se_pudo_activar", {
        detail: detalle,
        extension: actualizada ? this.publica(actualizada) : null,
      });
    }
  }

  async setEnabled(key, enabled) {
    const entrada = this.store.get(key);
    if (!entrada) return fallo("extension_no_encontrada");
    if (enabled === true) return this.activar(entrada);

    const directorio = path.join(this.rootDir, entrada.dirName);
    const cargada = this.cargadaPara(entrada, directorio);
    if (cargada) {
      try {
        this.adapter.removeExtension(cargada.id);
      } catch (error) {
        return fallo("no_se_pudo_desactivar", { detail: mensajeError(error) });
      }
    }
    const actualizada = this.store.update(entrada.key, {
      enabled: false,
      id: cargada?.id || entrada.id || null,
      lastError: null,
      updatedAt: new Date(this.now()).toISOString(),
    });
    return { ok: true, extension: actualizada ? this.publica(actualizada) : null };
  }

  async remove(key) {
    const entrada = this.store.get(key);
    if (!entrada) return fallo("extension_no_encontrada");
    const directorio = path.join(this.rootDir, entrada.dirName);
    const cargada = this.cargadaPara(entrada, directorio);
    if (cargada) {
      try {
        this.adapter.removeExtension(cargada.id);
      } catch (error) {
        return fallo("no_se_pudo_descargar", { detail: mensajeError(error) });
      }
    }
    if (esDirectorio(directorio)) {
      if (!dentroDe(this.rootDir, directorio) || path.resolve(directorio) === this.rootDir) {
        return fallo("ruta_no_permitida");
      }
      try {
        fs.rmSync(directorio, { recursive: true, force: true });
      } catch (error) {
        return fallo("no_se_pudo_borrar", { detail: mensajeError(error) });
      }
    }
    this.store.remove(entrada.key);
    return { ok: true, key: entrada.key };
  }

  async loadAllEnabled() {
    const cargadas = this.cargadas();
    for (const entrada of this.store.list()) {
      if (!entrada.enabled) continue;
      const directorio = path.join(this.rootDir, entrada.dirName);
      if (!esDirectorio(directorio)) {
        this.store.update(entrada.key, { lastError: "directorio_no_encontrado" });
        continue;
      }
      const yaCargada =
        (entrada.id && cargadas.some((ext) => ext?.id === entrada.id)) ||
        cargadas.some((ext) => ext?.path && path.resolve(ext.path) === path.resolve(directorio));
      if (yaCargada) {
        const ext = cargadas.find((item) => item?.path && path.resolve(item.path) === path.resolve(directorio));
        this.store.update(entrada.key, { id: ext?.id || entrada.id, lastError: null });
        continue;
      }
      try {
        const ext = await this.adapter.loadExtension(directorio);
        cargadas.push(ext);
        this.store.update(entrada.key, { id: ext?.id || entrada.id, lastError: null });
      } catch (error) {
        this.store.update(entrada.key, { lastError: mensajeError(error) });
      }
    }
    return this.list();
  }
}

module.exports = {
  ExtensionManager,
  ExtensionStore,
  encontrarRaizExtension,
  copiarDirectorioSeguro,
  extraerEntradasSeguro,
  dentroDe,
  slug,
  MAX_ZIP_BYTES,
};
