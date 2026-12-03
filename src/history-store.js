"use strict";

/**
 * Historial local de Barry Native.
 *
 * Persistencia real en JSON (userData/history.json), sin backend ni mocks.
 * - Solo URLs http/https (la start page, about:blank y la página de error no
 *   ensucian el historial).
 * - Deduplicación por URL: la visita más reciente sube al frente.
 * - Tope configurable (5,000 por defecto) y búsqueda por título/URL.
 * - Escritura atómica; si el archivo está corrupto se aparta y se arranca vacío.
 */

const fs = require("node:fs");
const path = require("node:path");

const LIMITE_POR_DEFECTO = 5000;

function esUrlHistoriable(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function normalizarEntrada(entrada) {
  if (!entrada || !esUrlHistoriable(entrada.url)) return null;
  const visitedAt = typeof entrada.visitedAt === "string" && !Number.isNaN(Date.parse(entrada.visitedAt))
    ? entrada.visitedAt
    : new Date().toISOString();
  return {
    url: entrada.url,
    title: typeof entrada.title === "string" && entrada.title.trim() ? entrada.title.trim() : entrada.url,
    visitedAt,
  };
}

class HistoryStore {
  constructor(filePath, { limite = LIMITE_POR_DEFECTO } = {}) {
    if (!filePath) throw new Error("HistoryStore requiere un filePath");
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
      const entrada = normalizarEntrada(item);
      if (!entrada || vistas.has(entrada.url)) continue;
      vistas.add(entrada.url);
      salida.push(entrada);
      if (salida.length >= this.limite) break;
    }
    return salida;
  }

  apartarCorrupto() {
    try {
      const destino = `${this.filePath}.corrupt-${Date.now()}`;
      fs.renameSync(this.filePath, destino);
    } catch {
      /* si no se puede apartar, se ignora: el historial no es crítico */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify({ version: 1, entries: this.entries }), "utf8");
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* escritura best-effort; la navegación no se bloquea por el historial */
    }
  }

  add({ url, title, visitedAt } = {}) {
    const entrada = normalizarEntrada({ url, title, visitedAt });
    if (!entrada) return false;
    this.entries = [entrada, ...this.entries.filter((item) => item.url !== entrada.url)].slice(0, this.limite);
    this.persistir();
    return true;
  }

  updateTitle(url, title) {
    if (!esUrlHistoriable(url) || typeof title !== "string" || !title.trim()) return false;
    const entrada = this.entries.find((item) => item.url === url);
    if (!entrada) return false;
    if (entrada.title === title.trim()) return false;
    entrada.title = title.trim();
    this.persistir();
    return true;
  }

  list({ query = "", limit = 200 } = {}) {
    const q = String(query || "").trim().toLowerCase();
    const filtradas = q
      ? this.entries.filter(
          (item) => item.url.toLowerCase().includes(q) || item.title.toLowerCase().includes(q),
        )
      : this.entries;
    const tope = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 200;
    return filtradas.slice(0, tope).map((item) => ({ ...item }));
  }

  clear() {
    this.entries = [];
    this.persistir();
  }
}

module.exports = { HistoryStore, esUrlHistoriable, LIMITE_POR_DEFECTO };
