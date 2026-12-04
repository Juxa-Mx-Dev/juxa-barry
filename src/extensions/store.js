"use strict";

/**
 * Persistencia de extensiones locales en `userData/extensions.json`.
 * Guarda solo metadatos validados y estado; no rutas absolutas, código ni
 * secretos. Los archivos viven en `userData/extensions/<id>/`.
 */

const fs = require("node:fs");
const path = require("node:path");

const VERSION_ARCHIVO = 1;
const PATRON_ID = /^ext_[a-z0-9][a-z0-9-]{2,79}$/;
const FUENTES = new Set(["folder", "zip"]);
const RUN_AT = new Set(["document_end", "document_idle"]);

function copia(valor) {
  return valor === undefined ? undefined : structuredClone(valor);
}

function esObjeto(valor) {
  return Boolean(valor) && typeof valor === "object" && !Array.isArray(valor);
}

function saneContentScript(entrada) {
  if (!esObjeto(entrada)) return null;
  const matches = Array.isArray(entrada.matches) ? entrada.matches.filter((m) => typeof m === "string" && m.trim()) : [];
  const js = Array.isArray(entrada.js) ? entrada.js.filter((j) => typeof j === "string" && j.trim()) : [];
  const css = Array.isArray(entrada.css) ? entrada.css.filter((c) => typeof c === "string" && c.trim()) : [];
  if (matches.length === 0 || (js.length === 0 && css.length === 0)) return null;
  return {
    matches: [...matches],
    js: [...js],
    css: [...css],
    runAt: RUN_AT.has(entrada.runAt) ? entrada.runAt : "document_idle",
    allFrames: false,
    world: "ISOLATED",
  };
}

function saneRegistro(entrada) {
  if (!esObjeto(entrada)) return null;
  if (typeof entrada.id !== "string" || !PATRON_ID.test(entrada.id)) return null;
  if (typeof entrada.name !== "string" || !entrada.name.trim()) return null;
  if (typeof entrada.version !== "string" || !entrada.version.trim()) return null;
  const contentScripts = Array.isArray(entrada.contentScripts) ? entrada.contentScripts.map(saneContentScript).filter(Boolean) : [];
  if (contentScripts.length === 0) return null;
  const permisos = Array.isArray(entrada.permissions)
    ? entrada.permissions.filter((p) => typeof p === "string" && p.trim())
    : [];
  const action = esObjeto(entrada.action)
    ? {
        defaultTitle: typeof entrada.action.defaultTitle === "string" ? entrada.action.defaultTitle : null,
        defaultIcon: typeof entrada.action.defaultIcon === "string" ? entrada.action.defaultIcon : null,
      }
    : null;
  const instalada =
    typeof entrada.installedAt === "string" && !Number.isNaN(Date.parse(entrada.installedAt))
      ? new Date(entrada.installedAt).toISOString()
      : new Date(0).toISOString();
  const actualizada =
    typeof entrada.updatedAt === "string" && !Number.isNaN(Date.parse(entrada.updatedAt))
      ? new Date(entrada.updatedAt).toISOString()
      : instalada;
  return {
    id: entrada.id,
    name: entrada.name.trim(),
    version: entrada.version.trim(),
    description: typeof entrada.description === "string" ? entrada.description : "",
    permissions: [...permisos],
    contentScripts,
    action,
    enabled: entrada.enabled !== false,
    source: FUENTES.has(entrada.source) ? entrada.source : "folder",
    installedAt: instalada,
    updatedAt: actualizada,
  };
}

class ExtensionStore {
  constructor(filePath, { now = () => new Date().toISOString() } = {}) {
    if (!filePath) throw new Error("ExtensionStore requiere un filePath");
    this.filePath = filePath;
    this.now = typeof now === "function" ? now : () => new Date().toISOString();
    this.data = { version: VERSION_ARCHIVO, developerMode: false, extensions: [] };
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      if (!esObjeto(data) || !Array.isArray(data.extensions)) {
        this.apartarCorrupto();
        return;
      }
      this.data = {
        version: VERSION_ARCHIVO,
        developerMode: data.developerMode === true,
        extensions: data.extensions.map(saneRegistro).filter(Boolean),
      };
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.data = { version: VERSION_ARCHIVO, developerMode: false, extensions: [] };
    }
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* la gestión de extensiones no bloquea el navegador */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify(this.data, null, 2), "utf8");
      fs.renameSync(temporal, this.filePath);
      return true;
    } catch {
      return false;
    }
  }

  developerMode() {
    return this.data.developerMode === true;
  }

  setDeveloperMode(habilitado) {
    this.data.developerMode = habilitado === true;
    this.persistir();
    return this.data.developerMode;
  }

  list() {
    return [...this.data.extensions]
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map((registro) => copia(registro));
  }

  get(id) {
    const registro = this.data.extensions.find((item) => item.id === id);
    return registro ? copia(registro) : null;
  }

  install(registro) {
    const saneado = saneRegistro(registro);
    if (!saneado) throw new Error("registro_de_extension_invalido");
    const existente = this.data.extensions.find((item) => item.id === saneado.id) || null;
    const ahora = this.now();
    const nuevo = {
      ...saneado,
      enabled: existente ? existente.enabled : saneado.enabled,
      installedAt: existente ? existente.installedAt : ahora,
      updatedAt: ahora,
    };
    const indice = this.data.extensions.findIndex((item) => item.id === nuevo.id);
    if (indice >= 0) this.data.extensions[indice] = nuevo;
    else this.data.extensions.push(nuevo);
    this.persistir();
    return copia(nuevo);
  }

  setEnabled(id, habilitado) {
    const registro = this.data.extensions.find((item) => item.id === id);
    if (!registro) return false;
    registro.enabled = habilitado === true;
    registro.updatedAt = this.now();
    this.persistir();
    return true;
  }

  remove(id) {
    const indice = this.data.extensions.findIndex((item) => item.id === id);
    if (indice < 0) return null;
    const [eliminado] = this.data.extensions.splice(indice, 1);
    this.persistir();
    return copia(eliminado);
  }
}

module.exports = { VERSION_ARCHIVO, PATRON_ID, ExtensionStore, saneRegistro };
