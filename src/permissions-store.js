"use strict";

/**
 * Permisos por sitio de Barry Native (clean-room, sin backend).
 *
 * Decisiones HITL de cámara/micrófono, ubicación, notificaciones, portapapeles
 * y compartir pantalla, persistidas por origen en `userData/permissions.json`.
 * La UI de Ajustes permite revisarlas y revocarlas. Fail-closed: sin decisión
 * guardada la app pregunta (nunca concede en silencio).
 */

const fs = require("node:fs");
const path = require("node:path");

// Conjunto de permisos que Barry media con aviso; el resto sigue fail-closed.
const PERMISOS = [
  "geolocation",
  "notifications",
  "media",
  "clipboard-read",
  "display-capture",
];

const NOMBRES = {
  geolocation: "Ubicación",
  notifications: "Notificaciones",
  media: "Cámara y micrófono",
  "clipboard-read": "Portapapeles",
  "display-capture": "Compartir pantalla",
};

function normalizarOrigen(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

function nombrePermiso(id) {
  return NOMBRES[id] || String(id);
}

class PermissionsStore {
  constructor(filePath) {
    if (!filePath) throw new Error("PermissionsStore requiere un filePath");
    this.filePath = filePath;
    this.grants = {};
    this.cargar();
  }

  cargar() {
    try {
      const crudo = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (crudo && typeof crudo === "object" && !Array.isArray(crudo)) {
        this.grants = this.sanitizar(crudo);
      }
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.grants = {};
    }
  }

  sanitizar(crudo) {
    const salida = {};
    for (const [origen, mapa] of Object.entries(crudo)) {
      const origenLimpio = normalizarOrigen(origen);
      if (!origenLimpio || !mapa || typeof mapa !== "object") continue;
      const porPermiso = {};
      for (const [permiso, permitido] of Object.entries(mapa)) {
        if (!PERMISOS.includes(permiso) || typeof permitido !== "boolean") continue;
        porPermiso[permiso] = permitido;
      }
      if (Object.keys(porPermiso).length) salida[origenLimpio] = porPermiso;
    }
    return salida;
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* permisos best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify(this.grants), "utf8");
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* no se bloquea la navegación por permisos */
    }
  }

  /** @returns {boolean|null} true=permitido, false=bloqueado, null=sin decisión */
  decision(origen, permiso) {
    const o = normalizarOrigen(origen);
    if (!o || !PERMISOS.includes(permiso)) return null;
    const porPermiso = this.grants[o];
    if (!porPermiso || typeof porPermiso[permiso] !== "boolean") return null;
    return porPermiso[permiso];
  }

  registrar(origen, permiso, permitido) {
    const o = normalizarOrigen(origen);
    if (!o || !PERMISOS.includes(permiso) || typeof permitido !== "boolean") return false;
    if (!this.grants[o]) this.grants[o] = {};
    this.grants[o][permiso] = permitido;
    this.persistir();
    return true;
  }

  revocar(origen, permiso) {
    const o = normalizarOrigen(origen);
    if (!o || !this.grants[o]) return false;
    if (!Object.prototype.hasOwnProperty.call(this.grants[o], permiso)) return false;
    delete this.grants[o][permiso];
    if (Object.keys(this.grants[o]).length === 0) delete this.grants[o];
    this.persistir();
    return true;
  }

  revocarOrigen(origen) {
    const o = normalizarOrigen(origen);
    if (!o || !this.grants[o]) return false;
    delete this.grants[o];
    this.persistir();
    return true;
  }

  listar() {
    return Object.entries(this.grants).map(([origen, porPermiso]) => ({
      origin: origen,
      permisos: Object.entries(porPermiso).map(([id, permitido]) => ({
        id,
        nombre: nombrePermiso(id),
        permitido,
      })),
    }));
  }
}

module.exports = { PermissionsStore, normalizarOrigen, nombrePermiso, PERMISOS };
