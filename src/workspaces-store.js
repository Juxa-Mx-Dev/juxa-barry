"use strict";

/**
 * Workspaces persistentes (userData/workspaces.json). Envuelve el core puro
 * (workspaces-core) con disco. Sin incógnito ni PII.
 */
const fs = require("node:fs");
const path = require("node:path");
const { normalizarWorkspace, activarWorkspace, workspaceActivo } = require("./workspaces-core");

const LIMITE_DEFECTO = 30;

class WorkspacesStore {
  constructor(filePath, { limite = LIMITE_DEFECTO } = {}) {
    if (!filePath) throw new Error("WorkspacesStore requiere un filePath");
    this.filePath = filePath;
    this.limite = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : LIMITE_DEFECTO;
    this.workspaces = [];
    this.cargar();
  }

  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.workspaces = Array.isArray(raw) ? raw.map(normalizarWorkspace).filter(Boolean) : [];
    } catch {
      this.workspaces = [];
    }
  }

  guardar() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.workspaces, null, 2));
    } catch {
      /* memoria */
    }
  }

  list() {
    return [...this.workspaces];
  }

  get activo() {
    return workspaceActivo(this.workspaces);
  }

  guardarWorkspace(id, nombre, tabs) {
    const ws = normalizarWorkspace({ id, nombre, tabs });
    if (!ws) return null;
    const existente = this.workspaces.find((w) => w.id === ws.id);
    if (existente) {
      existente.nombre = ws.nombre;
      existente.tabs = ws.tabs;
    } else {
      this.workspaces.push(ws);
      if (this.workspaces.length > this.limite) this.workspaces.shift();
    }
    this.guardar();
    return ws;
  }

  activar(id) {
    this.workspaces = activarWorkspace(this.workspaces, id);
    this.guardar();
    return this.activo;
  }

  eliminar(id) {
    const antes = this.workspaces.length;
    this.workspaces = this.workspaces.filter((w) => w.id !== id);
    const cambio = this.workspaces.length !== antes;
    if (cambio) this.guardar();
    return cambio;
  }
}

module.exports = { WorkspacesStore };
