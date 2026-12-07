"use strict";

/**
 * Sesiones de pestañas con nombre (userData/named-sessions.json).
 * Guarda/carga conjuntos de pestañas por nombre usando la serialización
 * canónica de tab-session.js. Sin incógnito, sin PII.
 */
const fs = require("node:fs");
const path = require("node:path");
const { serializar, normalizar } = require("./tab-session");

const LIMITE_DEFECTO = 50;
const MAX_NOMBRE = 60;

function nombreValido(nombre) {
  const n = String(nombre || "").trim();
  return n && n.length <= MAX_NOMBRE ? n : null;
}

class NamedSessionsStore {
  constructor(filePath, { limite = LIMITE_DEFECTO } = {}) {
    if (!filePath) throw new Error("NamedSessionsStore requiere un filePath");
    this.filePath = filePath;
    this.limite = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : LIMITE_DEFECTO;
    this.sesiones = [];
    this.cargar();
  }

  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.sesiones = Array.isArray(raw)
        ? raw.map((e) => {
            const nombre = nombreValido(e?.name);
            const sesion = normalizar(e);
            if (!nombre || !sesion) return null;
            return {
              name: nombre,
              tabs: sesion.tabs,
              activeIndex: sesion.activeIndex,
              savedAt: typeof e.savedAt === "string" ? e.savedAt : new Date().toISOString(),
            };
          }).filter(Boolean)
        : [];
    } catch {
      this.sesiones = [];
    }
  }

  guardar() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.sesiones, null, 2));
    } catch {
      /* sin permiso: se mantiene en memoria */
    }
  }

  list() {
    return [...this.sesiones].sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
  }

  guardarSesion(nombre, tabs, activeId) {
    const nombreOk = nombreValido(nombre);
    if (!nombreOk) return null;
    const sesion = serializar(tabs, activeId);
    const guardada = { name: nombreOk, tabs: sesion.tabs, activeIndex: sesion.activeIndex, savedAt: new Date().toISOString() };
    const existente = this.sesiones.find((s) => s.name === nombreOk);
    if (existente) {
      existente.tabs = guardada.tabs;
      existente.activeIndex = guardada.activeIndex;
      existente.savedAt = guardada.savedAt;
    } else {
      this.sesiones.push(guardada);
      if (this.sesiones.length > this.limite) this.sesiones.shift();
    }
    this.guardar();
    return guardada;
  }

  cargarSesion(nombre) {
    const nombreOk = nombreValido(nombre);
    const s = this.sesiones.find((x) => x.name === nombreOk);
    return s ? { tabs: s.tabs, activeIndex: s.activeIndex } : null;
  }

  eliminar(nombre) {
    const antes = this.sesiones.length;
    this.sesiones = this.sesiones.filter((s) => s.name !== nombreValido(nombre));
    const cambio = this.sesiones.length !== antes;
    if (cambio) this.guardar();
    return cambio;
  }
}

module.exports = { NamedSessionsStore, nombreValido, MAX_NOMBRE };
