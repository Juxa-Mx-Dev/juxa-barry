"use strict";

/**
 * Actualizador de Barry Native.
 *
 * Reglas duras:
 * - Solo usa un feed propio declarado por `BARRY_UPDATE_FEED` (provider
 *   `generic`). Nunca cae a GitHub ni a un proveedor por defecto.
 * - Sin feed el actualizador queda deshabilitado: no se carga
 *   `electron-updater`, no se consulta la red y no se descarga nada.
 * - La comprobación automática solo corre en una app empaquetada. En tests se
 *   inyecta un autoUpdater falso y no se dispara ninguna descarga.
 */

const ESTADOS = new Set([
  "disabled",
  "idle",
  "checking",
  "available",
  "not-available",
  "downloading",
  "downloaded",
  "error",
]);

function normalizarFeed(valor) {
  const crudo = typeof valor === "string" ? valor.trim() : "";
  if (!crudo) return null;
  let url;
  try {
    url = new URL(crudo);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // HTTP solo se acepta en loopback (feed de desarrollo); producción va por TLS.
  if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    return null;
  }
  if (url.username || url.password) return null;
  url.hash = "";
  url.search = "";
  return url.href.replace(/\/+$/, "");
}

function feedDesdeEnv(env = process.env) {
  return normalizarFeed(env?.BARRY_UPDATE_FEED);
}

function mensajeError(error) {
  const texto = String(error?.message || error || "error_desconocido");
  return texto.slice(0, 300);
}

function estadoInicial(feed) {
  return {
    enabled: Boolean(feed),
    feed: feed || null,
    state: feed ? "idle" : "disabled",
    version: null,
    percent: null,
    error: null,
    checkedAt: null,
  };
}

class UpdateManager {
  /**
   * @param {{
   *   feed?: string | null,
   *   autoUpdater?: object | null,
   *   onStatus?: ((estado: object) => void) | null,
   *   appIsPackaged?: boolean,
   *   autoCheck?: boolean,
   *   delayMs?: number,
   * }} [opciones]
   */
  constructor(opciones = {}) {
    this.feed = normalizarFeed(opciones.feed);
    this.autoUpdater = opciones.autoUpdater || null;
    this.onStatus = typeof opciones.onStatus === "function" ? opciones.onStatus : null;
    this.appIsPackaged = opciones.appIsPackaged === true;
    this.autoCheck = opciones.autoCheck !== false;
    this.delayMs = Number.isFinite(opciones.delayMs) ? Math.max(0, opciones.delayMs) : 15_000;
    this.timer = null;
    this.estado = estadoInicial(this.feed);
    if (this.feed) this.configurar();
  }

  configurar() {
    const actualizador = this.autoUpdater;
    if (!actualizador) {
      this.actualizar({
        state: "error",
        error: "electron-updater no está disponible",
      });
      return;
    }
    // Sin descarga automática: Barry avisa y el usuario decide.
    actualizador.autoDownload = false;
    actualizador.autoInstallOnAppQuit = false;
    try {
      // Provider explícito: el feed viene de BARRY_UPDATE_FEED, no de GitHub.
      actualizador.setFeedURL({ provider: "generic", url: this.feed });
    } catch (error) {
      this.actualizar({ state: "error", error: mensajeError(error) });
      return;
    }
    actualizador.on?.("checking-for-update", () => {
      this.actualizar({ state: "checking", error: null });
    });
    actualizador.on?.("update-available", (info) => {
      this.actualizar({
        state: "available",
        version: info?.version ? String(info.version) : null,
        error: null,
        checkedAt: new Date().toISOString(),
      });
    });
    actualizador.on?.("update-not-available", (info) => {
      this.actualizar({
        state: "not-available",
        version: info?.version ? String(info.version) : null,
        error: null,
        checkedAt: new Date().toISOString(),
      });
    });
    actualizador.on?.("download-progress", (progreso) => {
      const porcentaje = Number(progreso?.percent);
      this.actualizar({
        state: "downloading",
        percent: Number.isFinite(porcentaje)
          ? Math.max(0, Math.min(100, porcentaje))
          : null,
        error: null,
      });
    });
    actualizador.on?.("update-downloaded", (info) => {
      this.actualizar({
        state: "downloaded",
        version: info?.version ? String(info.version) : this.estado.version,
        percent: 100,
        error: null,
      });
    });
    actualizador.on?.("error", (error) => {
      this.actualizar({
        state: "error",
        error: mensajeError(error),
        checkedAt: new Date().toISOString(),
      });
    });
  }

  actualizar(cambios) {
    const siguiente = { ...this.estado, ...cambios };
    if (!ESTADOS.has(siguiente.state)) siguiente.state = "error";
    this.estado = siguiente;
    try {
      this.onStatus?.(this.status());
    } catch {
      /* la UI no debe romper el updater */
    }
  }

  status() {
    return { ...this.estado };
  }

  async check() {
    if (!this.feed) return this.status();
    if (!this.autoUpdater) {
      this.actualizar({ state: "error", error: "electron-updater no está disponible" });
      return this.status();
    }
    this.actualizar({ state: "checking", error: null });
    try {
      await this.autoUpdater.checkForUpdates();
    } catch (error) {
      this.actualizar({
        state: "error",
        error: mensajeError(error),
        checkedAt: new Date().toISOString(),
      });
    }
    return this.status();
  }

  async download() {
    if (!this.feed || !this.autoUpdater) return this.status();
    if (this.estado.state !== "available" && this.estado.state !== "error") {
      return this.status();
    }
    this.actualizar({ state: "downloading", percent: 0, error: null });
    try {
      await this.autoUpdater.downloadUpdate();
    } catch (error) {
      this.actualizar({ state: "error", error: mensajeError(error) });
    }
    return this.status();
  }

  install() {
    if (!this.feed || !this.autoUpdater) return false;
    if (this.estado.state !== "downloaded") return false;
    try {
      this.autoUpdater.quitAndInstall(false, true);
      return true;
    } catch {
      return false;
    }
  }

  /** Comprobación diferida solo en app empaquetada y con feed configurado. */
  scheduleAutoCheck() {
    if (!this.feed || !this.autoCheck || !this.appIsPackaged) return false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.check();
    }, this.delayMs);
    this.timer.unref?.();
    return true;
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = {
  UpdateManager,
  normalizarFeed,
  feedDesdeEnv,
  estadoInicial,
};
