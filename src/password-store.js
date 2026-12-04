"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/**
 * Bóveda de contraseñas local cifrada con safeStorage (Keychain/DPAPI/libsecret).
 * Nunca se guarda la contraseña en claro; sin sync.
 */
class PasswordStore {
  constructor(file, safeStorage) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.entradas = this.cargar();
  }
  disponible() {
    try { return Boolean(this.safeStorage?.isEncryptionAvailable?.()); } catch { return false; }
  }
  cargar() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (!Array.isArray(raw?.entradas)) return [];
      return raw.entradas
        .map((e) => {
          try {
            return { ...e, password: this.safeStorage.decryptString(Buffer.from(e.cifrado, "base64")) };
          } catch { return null; }
        })
        .filter(Boolean);
    } catch { return []; }
  }
  guardar() {
    if (!this.disponible()) return false;
    try {
      const salida = this.entradas.map((e) => ({
        id: e.id,
        origin: e.origin,
        username: e.username,
        cifrado: this.safeStorage.encryptString(e.password).toString("base64"),
      }));
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ entradas: salida }, null, 2), { mode: 0o600 });
      return true;
    } catch { return false; }
  }
  list() {
    return this.entradas.map((e) => ({ id: e.id, origin: e.origin, username: e.username }));
  }
  save({ origin, username, password }) {
    if (!this.disponible()) return { ok: false, error: "sin_cifrado" };
    const url = String(origin || "").trim();
    const user = String(username || "").trim();
    const pass = String(password || "");
    if (!url || !user || !pass) return { ok: false, error: "incompleto" };
    const id = crypto.randomUUID?.() || `pw_${Date.now()}`;
    this.entradas.push({ id, origin: url, username: user, password: pass });
    return this.guardar() ? { ok: true, id } : { ok: false, error: "no_guardado" };
  }
  remove(id) {
    const antes = this.entradas.length;
    this.entradas = this.entradas.filter((e) => e.id !== id);
    if (this.entradas.length === antes) return false;
    this.guardar();
    return true;
  }
}

module.exports = { PasswordStore };
