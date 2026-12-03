"use strict";

/**
 * Identidad local del dispositivo para emparejamiento.
 *
 * - `device_id` persistente en `userData/device-pairing.json`.
 * - No genera ni guarda secretos, tokens ni claves; no requiere red.
 * - El comando de la app solo muestra/copia el id (texto plano) para que el
 *   usuario lo pegue donde corresponda.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PATRON_ID = /^[a-zA-Z0-9][a-zA-Z0-9:_-]{7,79}$/;

function generarDeviceId() {
  const aleatorio = crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, "")
    : crypto.randomBytes(16).toString("hex");
  return `barry-dev-${aleatorio.slice(0, 20)}`;
}

function idValido(valor) {
  return typeof valor === "string" && PATRON_ID.test(valor.trim());
}

class DevicePairingStore {
  constructor(filePath, { idFactory } = {}) {
    if (!filePath) throw new Error("DevicePairingStore requiere un filePath");
    this.filePath = filePath;
    this.idFactory = typeof idFactory === "function" ? idFactory : generarDeviceId;
    this.datos = null;
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      if (data && idValido(data.deviceId)) {
        this.datos = {
          deviceId: String(data.deviceId).trim(),
          createdAt: Number.isNaN(Date.parse(data.createdAt))
            ? new Date(0).toISOString()
            : new Date(data.createdAt).toISOString(),
        };
        return;
      }
      this.apartarCorrupto();
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
    }
    this.crear();
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* identidad best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(
        temporal,
        JSON.stringify({ version: 1, deviceId: this.datos.deviceId, createdAt: this.datos.createdAt }, null, 2),
        "utf8",
      );
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* si no se puede persistir, el id sigue vivo en memoria */
    }
  }

  crear() {
    let id = "";
    for (let intento = 0; intento < 5; intento += 1) {
      const candidato = this.idFactory();
      if (idValido(candidato)) {
        id = String(candidato).trim();
        break;
      }
    }
    if (!id) id = generarDeviceId();
    this.datos = { deviceId: id, createdAt: new Date().toISOString() };
    this.persistir();
    return this.info();
  }

  id() {
    return this.datos.deviceId;
  }

  info() {
    return {
      deviceId: this.datos.deviceId,
      createdAt: this.datos.createdAt,
      label: "Barry by JUXA · dispositivo local",
    };
  }

  /** Texto exacto que se copia al portapapeles. */
  text() {
    return this.datos.deviceId;
  }
}

module.exports = { DevicePairingStore, generarDeviceId, idValido };
