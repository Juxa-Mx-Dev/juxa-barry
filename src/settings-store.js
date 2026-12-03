"use strict";

/**
 * Settings persistentes de Barry Native (userData/settings.json).
 * Sin secretos: solo preferencias de UI/browser.
 */
const fs = require("node:fs");
const path = require("node:path");

class SettingsStore {
  constructor(filePath) {
    if (!filePath) throw new Error("SettingsStore requiere un filePath");
    this.filePath = filePath;
    this.data = {};
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      this.data = data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.data = {};
    }
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* preferencias best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify(this.data), "utf8");
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* no se bloquea el navegador por settings */
    }
  }

  get(key, fallback = null) {
    return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : fallback;
  }

  set(key, value) {
    this.data[String(key)] = value;
    this.persistir();
    return value;
  }

  all() {
    return { ...this.data };
  }
}

module.exports = { SettingsStore };
