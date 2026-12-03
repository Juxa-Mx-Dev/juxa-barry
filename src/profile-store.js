"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/**
 * Perfiles locales con partición aislada (cookies/sesión separadas).
 * Sin passwords ni sync: no se finge lo que no existe.
 */
class ProfileStore {
  constructor(file) {
    this.file = file;
    this.datos = this.cargar();
  }
  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (Array.isArray(raw?.profiles) && raw.profiles.length) return raw;
    } catch { /* nuevo */ }
    return { activeId: "principal", profiles: [{ id: "principal", name: "Principal", createdAt: Date.now() }] };
  }
  guardar() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.datos, null, 2));
    } catch { /* best effort */ }
  }
  list() {
    return this.datos.profiles.map((p) => ({ ...p }));
  }
  active() {
    return this.datos.profiles.find((p) => p.id === this.datos.activeId) || this.datos.profiles[0];
  }
  setActive(id) {
    if (!this.datos.profiles.some((p) => p.id === id)) return false;
    this.datos.activeId = id;
    this.guardar();
    return true;
  }
  create(name) {
    const limpio = String(name || "").trim().slice(0, 40) || "Perfil";
    const id = `p_${crypto.randomUUID?.() || Date.now()}`;
    this.datos.profiles.push({ id, name: limpio, createdAt: Date.now() });
    this.guardar();
    return { id, name: limpio };
  }
  rename(id, name) {
    const p = this.datos.profiles.find((x) => x.id === id);
    if (!p) return false;
    p.name = String(name || "").trim().slice(0, 40) || p.name;
    this.guardar();
    return true;
  }
  partitionFor(id) {
    return `persist:barry-${String(id || "principal")}`;
  }
}

module.exports = { ProfileStore };
