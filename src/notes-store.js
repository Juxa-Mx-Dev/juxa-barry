"use strict";

/**
 * Notas de Barry Native (userData/notes.json).
 * Nota simple de texto plano + timestamps. Sin PII en el nombre del archivo.
 */
const fs = require("node:fs");
const path = require("node:path");

const LIMITE_DEFECTO = 500;
const MAX_TEXTO = 5000;

function normalizarNota(entrada) {
  if (!entrada || typeof entrada.texto !== "string" || !entrada.texto.trim()) return null;
  const ahora = new Date().toISOString();
  return {
    id: typeof entrada.id === "string" && entrada.id ? entrada.id : `n_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    texto: entrada.texto.trim().slice(0, MAX_TEXTO),
    createdAt: typeof entrada.createdAt === "string" ? entrada.createdAt : ahora,
    updatedAt: typeof entrada.updatedAt === "string" ? entrada.updatedAt : ahora,
  };
}

class NotesStore {
  constructor(filePath, { limite = LIMITE_DEFECTO } = {}) {
    if (!filePath) throw new Error("NotesStore requiere un filePath");
    this.filePath = filePath;
    this.limite = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : LIMITE_DEFECTO;
    this.notas = [];
    this.cargar();
  }

  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.notas = Array.isArray(raw) ? raw.map(normalizarNota).filter(Boolean) : [];
    } catch {
      this.notas = [];
    }
  }

  guardar() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.notas, null, 2));
    } catch {
      /* sin permiso: se mantiene en memoria */
    }
  }

  list() {
    return [...this.notas].sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  }

  agregar(texto) {
    const nota = normalizarNota({ texto });
    if (!nota) return null;
    this.notas.push(nota);
    if (this.notas.length > this.limite) this.notas.shift();
    this.guardar();
    return nota;
  }

  actualizar(id, texto) {
    const nota = this.notas.find((n) => n.id === id);
    if (!nota || typeof texto !== "string" || !texto.trim()) return false;
    nota.texto = texto.trim().slice(0, MAX_TEXTO);
    nota.updatedAt = new Date().toISOString();
    this.guardar();
    return true;
  }

  eliminar(id) {
    const antes = this.notas.length;
    this.notas = this.notas.filter((n) => n.id !== id);
    const cambio = this.notas.length !== antes;
    if (cambio) this.guardar();
    return cambio;
  }
}

module.exports = { NotesStore, normalizarNota, MAX_TEXTO };
