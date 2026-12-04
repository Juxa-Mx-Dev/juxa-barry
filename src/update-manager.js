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

// Chequeo periódico tipo Chrome: al arrancar y cada 4 horas. Solo consulta el
// feed; nunca descarga ni instala sin una acción explícita del usuario.
const INTERVALO_CHEQUEO_MS = 4 * 60 * 60 * 1000;

/**
 * Decide si una transición de estado merece una notificación nativa. Es una
 * función pura para poder probarla sin Electron ni red.
 *
 * - `available`: una versión nueva apareció en el feed.
 * - `ready`: la actualización ya se descargó y toca reiniciar.
 * - Sin feed (`enabled: false`) nunca hay notificación.
 */
function notificacionParaTransicion(anterior, siguiente) {
  if (!siguiente?.enabled) return null;
  const previo = anterior?.state;
  const version = siguiente.version ? String(siguiente.version) : null;
  if (siguiente.state === "available" && previo !== "available") {
    return {
      kind: "available",
      version,
      title: "Actualización disponible",
      body: version
        ? `Barry ${version} está disponible. Haz clic para abrir Ajustes y descargarla.`
        : "Hay una nueva versión de Barry. Haz clic para abrir Ajustes y descargarla.",
    };
  }
  if (siguiente.state === "downloaded" && previo !== "downloaded") {
    return {
      kind: "ready",
      version,
      title: "Actualización lista; reiniciar",
      body: version
        ? `Barry ${version} ya se descargó. Haz clic para reiniciar e instalar.`
        : "La actualización ya se descargó. Haz clic para reiniciar e instalar.",
    };
  }
  return null;
}

/** Evita repetir la misma notificación cada 4 h para la misma versión. */
function claveNotificacion(aviso) {
  return aviso ? `${aviso.kind}:${aviso.version || "sin-version"}` : null;
}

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
   *   onNotify?: ((aviso: object) => void) | null,
   *   appIsPackaged?: boolean,
   *   autoCheck?: boolean,
   *   delayMs?: number,
   *   intervalMs?: number,
   * }} [opciones]
   */
  constructor(opciones = {}) {
    this.feed = normalizarFeed(opciones.feed);
    this.autoUpdater = opciones.autoUpdater || null;
    this.onStatus = typeof opciones.onStatus === "function" ? opciones.onStatus : null;
    this.onNotify = typeof opciones.onNotify === "function" ? opciones.onNotify : null;
    this.appIsPackaged = opciones.appIsPackaged === true;
    this.autoCheck = opciones.autoCheck !== false;
    this.delayMs = Number.isFinite(opciones.delayMs) ? Math.max(0, opciones.delayMs) : 15_000;
    this.intervalMs = Number.isFinite(opciones.intervalMs)
      ? Math.max(1_000, opciones.intervalMs)
      : INTERVALO_CHEQUEO_MS;
    this.timer = null;
    this.periodicoActivo = false;
    this.notificados = new Set();
    this.descargado = false;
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
      const version = info?.version ? String(info.version) : null;
      // Si ya se descargó esta versión, no se pierde el botón "Reiniciar e
      // instalar": un chequeo posterior no debe degradar el estado.
      if (this.descargado && (!version || this.estado.version === version)) {
        this.actualizar({ state: "downloaded", checkedAt: new Date().toISOString() });
        return;
      }
      this.descargado = false;
      this.actualizar({
        state: "available",
        version,
        error: null,
        checkedAt: new Date().toISOString(),
      });
    });
    actualizador.on?.("update-not-available", (info) => {
      if (this.descargado) {
        this.actualizar({ state: "downloaded", checkedAt: new Date().toISOString() });
        return;
      }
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
      this.descargado = true;
      this.actualizar({
        state: "downloaded",
        version: info?.version ? String(info.version) : this.estado.version,
        percent: 100,
        error: null,
      });
    });
    actualizador.on?.("error", (error) => {
      // Un fallo de chequeo no invalida una actualización ya descargada.
      if (this.descargado) return;
      this.actualizar({
        state: "error",
        error: mensajeError(error),
        checkedAt: new Date().toISOString(),
      });
    });
  }

  actualizar(cambios) {
    const anterior = this.estado;
    const siguiente = { ...this.estado, ...cambios };
    if (!ESTADOS.has(siguiente.state)) siguiente.state = "error";
    this.estado = siguiente;
    try {
      this.onStatus?.(this.status());
    } catch {
      /* la UI no debe romper el updater */
    }
    const aviso = notificacionParaTransicion(anterior, siguiente);
    const clave = claveNotificacion(aviso);
    if (aviso && clave && !this.notificados.has(clave)) {
      this.notificados.add(clave);
      try {
        this.onNotify?.(aviso);
      } catch {
        /* la notificación es best-effort */
      }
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
    // Evita chequeos concurrentes (manual + periódico o descarga en curso).
    if (this.estado.state === "checking" || this.estado.state === "downloading") {
      return this.status();
    }
    this.actualizar({ state: "checking", error: null });
    try {
      await this.autoUpdater.checkForUpdates();
    } catch (error) {
      if (this.descargado) return this.status();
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

  /**
   * Chequeo tipo Chrome: uno al arrancar (tras `delayMs`) y luego uno cada
   * `intervalMs` (4 h por defecto). Solo en app empaquetada y con feed.
   * No descarga ni instala: eso siempre lo decide el usuario.
   */
  scheduleAutoCheck() {
    if (!this.feed || !this.autoCheck || !this.appIsPackaged) return false;
    this.periodicoActivo = true;
    this.programarChequeo(this.delayMs);
    return true;
  }

  programarChequeo(esperaMs) {
    if (!this.periodicoActivo) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      this.timer = null;
      if (!this.periodicoActivo) return;
      await this.check();
      if (this.periodicoActivo) this.programarChequeo(this.intervalMs);
    }, Math.max(0, esperaMs));
    this.timer.unref?.();
  }

  stop() {
    this.periodicoActivo = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = {
  UpdateManager,
  normalizarFeed,
  feedDesdeEnv,
  estadoInicial,
  notificacionParaTransicion,
  claveNotificacion,
  INTERVALO_CHEQUEO_MS,
};
