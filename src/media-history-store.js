"use strict";

/**
 * Historial de medios (userData/media-history.json).
 * Registra páginas que reproducen audio/vídeo (media-started-playing de Electron).
 * Solo URL+título+fecha; sin PII de contenido.
 */
const fs = require("node:fs");
const path = require("node:path");

const LIMITE_DEFECTO = 300;

function normalizarEntrada(entrada) {
  if (!entrada || typeof entrada.url !== "string" || !/^https?:\/\//i.test(entrada.url)) return null;
  return {
    url: entrada.url,
    title: typeof entrada.title === "string" && entrada.title.trim() ? entrada.title.trim() : entrada.url,
    createdAt: typeof entrada.createdAt === "string" ? entrada.createdAt : new Date().toISOString(),
  };
}

class MediaHistoryStore {
  constructor(filePath, { limite = LIMITE_DEFECTO } = {}) {
    if (!filePath) throw new Error("MediaHistoryStore requiere un filePath");
    this.filePath = filePath;
    this.limite = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : LIMITE_DEFECTO;
    this.entradas = [];
    this.cargar();
  }

  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.entradas = Array.isArray(raw) ? raw.map(normalizarEntrada).filter(Boolean) : [];
    } catch {
      this.entradas = [];
    }
  }

  guardar() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.entradas, null, 2));
    } catch {
      /* sin permiso: memoria */
    }
  }

  list() {
    // Nuevo primero por orden de inserción (dedupe re-inserta al final).
    return [...this.entradas].reverse();
  }

  agregar({ url, title } = {}) {
    const entrada = normalizarEntrada({ url, title });
    if (!entrada) return null;
    // Dedupe por url (mueve al frente).
    this.entradas = this.entradas.filter((e) => e.url !== entrada.url);
    this.entradas.push(entrada);
    if (this.entradas.length > this.limite) this.entradas.shift();
    this.guardar();
    return entrada;
  }
}

module.exports = { MediaHistoryStore, normalizarEntrada };
