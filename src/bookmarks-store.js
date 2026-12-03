"use strict";

/**
 * Favoritos persistentes de Barry Native (userData/bookmarks.json).
 * Solo URLs http/https; dedupe por URL; toggle real; sin PII.
 */
const fs = require("node:fs");
const path = require("node:path");

const LIMITE_POR_DEFECTO = 2000;

function esUrlFavorita(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function normalizar(entrada) {
  if (!entrada || !esUrlFavorita(entrada.url)) return null;
  return {
    url: entrada.url,
    title:
      typeof entrada.title === "string" && entrada.title.trim()
        ? entrada.title.trim()
        : entrada.url,
    createdAt:
      typeof entrada.createdAt === "string" && !Number.isNaN(Date.parse(entrada.createdAt))
        ? entrada.createdAt
        : new Date().toISOString(),
  };
}

class BookmarksStore {
  constructor(filePath, { limite = LIMITE_POR_DEFECTO } = {}) {
    if (!filePath) throw new Error("BookmarksStore requiere un filePath");
    this.filePath = filePath;
    this.limite = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : LIMITE_POR_DEFECTO;
    this.entries = [];
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      const lista = Array.isArray(data) ? data : Array.isArray(data?.entries) ? data.entries : [];
      this.entries = this.sanitizar(lista);
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.entries = [];
    }
  }

  sanitizar(lista) {
    const vistas = new Set();
    const salida = [];
    for (const item of lista) {
      const entrada = normalizar(item);
      if (!entrada || vistas.has(entrada.url)) continue;
      vistas.add(entrada.url);
      salida.push(entrada);
      if (salida.length >= this.limite) break;
    }
    return salida;
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* favoritos best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify({ version: 1, entries: this.entries }), "utf8");
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* no se bloquea la navegación por favoritos */
    }
  }

  list({ query = "", limit = 500 } = {}) {
    const q = String(query || "").trim().toLowerCase();
    const filtradas = q
      ? this.entries.filter(
          (item) => item.url.toLowerCase().includes(q) || item.title.toLowerCase().includes(q),
        )
      : this.entries;
    const tope = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 500;
    return filtradas.slice(0, tope).map((item) => ({ ...item }));
  }

  has(url) {
    return this.entries.some((item) => item.url === url);
  }

  toggle({ url, title } = {}) {
    if (!esUrlFavorita(url)) return { active: false, changed: false };
    const existente = this.entries.findIndex((item) => item.url === url);
    if (existente >= 0) {
      this.entries.splice(existente, 1);
      this.persistir();
      return { active: false, changed: true };
    }
    const entrada = normalizar({ url, title });
    if (!entrada) return { active: false, changed: false };
    this.entries = [entrada, ...this.entries].slice(0, this.limite);
    this.persistir();
    return { active: true, changed: true };
  }

  remove(url) {
    const antes = this.entries.length;
    this.entries = this.entries.filter((item) => item.url !== url);
    if (this.entries.length !== antes) this.persistir();
    return this.entries.length !== antes;
  }

  clear() {
    this.entries = [];
    this.persistir();
  }
}

module.exports = { BookmarksStore, esUrlFavorita };
