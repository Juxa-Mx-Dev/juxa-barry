"use strict";

/**
 * Estado persistente de extensiones por perfil (userData/extensions-<perfil>.json).
 *
 * Guarda solo metadatos y la decisión del usuario (activa/desactivada). El
 * código de la extensión vive en userData/extensions/<perfil>/<clave>/ y el
 * runtime real es Chromium vía `session.loadExtension`. Sin secretos.
 */

const fs = require("node:fs");
const path = require("node:path");

const MAX_ENTRADAS = 200;
const MAX_ERROR = 400;
const CLAVE_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const ID_RE = /^[a-z0-9_-]{1,128}$/i;
const FUENTES = new Set(["folder", "zip", "external"]);

function recortar(texto, max) {
  const limpio = String(texto ?? "").replace(/\s+/g, " ").trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, Math.max(0, max - 1))}…`;
}

function listaTexto(valor, max = 128) {
  if (!Array.isArray(valor)) return [];
  const salida = [];
  for (const item of valor) {
    if (typeof item !== "string") continue;
    const limpio = item.trim().slice(0, max);
    if (limpio && !salida.includes(limpio)) salida.push(limpio);
    if (salida.length >= 128) break;
  }
  return salida;
}

function normalizarEntrada(item) {
  if (!item || typeof item !== "object") return null;
  const clave = typeof item.key === "string" ? item.key.trim() : "";
  if (!CLAVE_RE.test(clave)) return null;
  const dirName = typeof item.dirName === "string" && CLAVE_RE.test(item.dirName)
    ? item.dirName
    : clave;
  const name = recortar(item.name, 100);
  const version = recortar(item.version, 40);
  if (!name || !version) return null;
  const id = typeof item.id === "string" && ID_RE.test(item.id.trim()) ? item.id.trim() : null;
  const manifestVersion = Number(item.manifestVersion) === 2 ? 2 : 3;
  const installedAt = Number.isNaN(Date.parse(item.installedAt))
    ? new Date(0).toISOString()
    : new Date(item.installedAt).toISOString();
  return {
    key: clave,
    dirName,
    id,
    name,
    version,
    description: recortar(item.description, 200),
    manifestVersion,
    permissions: listaTexto(item.permissions, 128),
    hostPermissions: listaTexto(item.hostPermissions, 256),
    warnings: listaTexto(item.warnings, 160),
    enabled: item.enabled !== false,
    installedAt,
    lastError: item.lastError ? recortar(item.lastError, MAX_ERROR) : null,
    source: FUENTES.has(item.source) ? item.source : "folder",
    updatedAt: Number.isNaN(Date.parse(item.updatedAt))
      ? installedAt
      : new Date(item.updatedAt).toISOString(),
  };
}

class ExtensionStore {
  constructor(filePath) {
    if (!filePath) throw new Error("ExtensionStore requiere un filePath");
    this.filePath = filePath;
    this.extensions = [];
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      const lista = Array.isArray(data) ? data : Array.isArray(data?.extensions) ? data.extensions : [];
      this.extensions = this.sanitizar(lista);
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.extensions = [];
    }
  }

  sanitizar(lista) {
    const salida = [];
    const claves = new Set();
    for (const item of lista) {
      const entrada = normalizarEntrada(item);
      if (!entrada || claves.has(entrada.key)) continue;
      claves.add(entrada.key);
      salida.push(entrada);
      if (salida.length >= MAX_ENTRADAS) break;
    }
    return salida;
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* estado best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(
        temporal,
        JSON.stringify({ version: 1, extensions: this.extensions }, null, 2),
        "utf8",
      );
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* no se bloquea el navegador por el estado de extensiones */
    }
  }

  list() {
    return this.extensions.map((entrada) => ({
      ...entrada,
      permissions: [...entrada.permissions],
      hostPermissions: [...entrada.hostPermissions],
      warnings: [...entrada.warnings],
    }));
  }

  get(key) {
    const buscada = String(key ?? "");
    return this.extensions.find((entrada) => entrada.key === buscada) || null;
  }

  upsert(entrada) {
    const normalizada = normalizarEntrada(entrada);
    if (!normalizada) throw new Error("entrada_invalida");
    const indice = this.extensions.findIndex((item) => item.key === normalizada.key);
    if (indice >= 0) this.extensions[indice] = normalizada;
    else this.extensions.push(normalizada);
    this.persistir();
    return normalizada;
  }

  update(key, cambios) {
    const entrada = this.get(key);
    if (!entrada) return null;
    const actualizada = normalizarEntrada({ ...entrada, ...cambios, key: entrada.key });
    if (!actualizada) return null;
    const indice = this.extensions.indexOf(entrada);
    this.extensions[indice] = actualizada;
    this.persistir();
    return actualizada;
  }

  remove(key) {
    const antes = this.extensions.length;
    this.extensions = this.extensions.filter((entrada) => entrada.key !== String(key ?? ""));
    if (this.extensions.length === antes) return false;
    this.persistir();
    return true;
  }
}

module.exports = { ExtensionStore, normalizarEntrada, MAX_ENTRADAS };
