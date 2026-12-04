"use strict";

/**
 * Scheduler local mínimo de Barry Native.
 *
 * - Cola persistente en `userData/scheduler.json` (escritura atómica).
 * - Solo tres tipos declarativos: abrir URL, buscar, notificar. Nunca evalúa
 *   código ni acepta scripts: el executor lo define el proceso main.
 * - Un tick en main llama a `processDue(now, ejecutar)`; las tareas vencidas se
 *   ejecutan en orden, se marcan y se persisten. Soporta repetición opcional.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const TIPOS = new Set(["open_url", "search", "notify"]);
const ESTADOS = new Set(["pending", "running", "done", "failed", "cancelled"]);
const MAX_TAREAS = 200;
const MAX_LABEL = 120;
const MAX_REPETICION_MINUTOS = 7 * 24 * 60;

function recortar(texto, max) {
  const limpio = String(texto || "").replace(/\s+/g, " ").trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, Math.max(0, max - 1))}…`;
}

function esUrlHttp(valor) {
  try {
    const url = new URL(String(valor));
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function normalizarPayload(tipo, payload) {
  const datos = payload && typeof payload === "object" ? payload : {};
  if (tipo === "open_url") {
    const url = esUrlHttp(datos.url);
    return url ? { url } : null;
  }
  if (tipo === "search") {
    const query = recortar(datos.query, 300);
    return query ? { query } : null;
  }
  if (tipo === "notify") {
    const message = recortar(datos.message, 500);
    return message ? { message } : null;
  }
  return null;
}

function normalizarRunAt(valor) {
  let numero = valor;
  if (valor instanceof Date) numero = valor.getTime();
  else if (typeof valor === "string") numero = Date.parse(valor);
  else if (typeof valor === "number") numero = valor;
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.floor(numero);
}

function normalizarRepeticion(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return null;
  const entero = Math.floor(numero);
  if (entero < 1 || entero > MAX_REPETICION_MINUTOS) return null;
  return entero;
}

function tareaPublica(tarea) {
  return {
    ...tarea,
    payload: { ...tarea.payload },
  };
}

class SchedulerStore {
  constructor(filePath, { idFactory } = {}) {
    if (!filePath) throw new Error("SchedulerStore requiere un filePath");
    this.filePath = filePath;
    this.idFactory = typeof idFactory === "function"
      ? idFactory
      : () => `sched_${crypto.randomUUID?.() || crypto.randomBytes(16).toString("hex")}`;
    this.tasks = [];
    this.procesando = false;
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      const lista = Array.isArray(data) ? data : Array.isArray(data?.tasks) ? data.tasks : [];
      this.tasks = this.sanitizar(lista);
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.tasks = [];
    }
  }

  sanitizar(lista) {
    const salida = [];
    const ids = new Set();
    for (const item of lista) {
      if (!item || typeof item !== "object") continue;
      const tipo = TIPOS.has(item.type) ? item.type : null;
      if (!tipo) continue;
      const payload = normalizarPayload(tipo, item.payload);
      if (!payload) continue;
      const runAt = normalizarRunAt(item.runAt);
      if (!runAt) continue;
      const id = typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 80) : null;
      if (!id || ids.has(id)) continue;
      ids.add(id);
      let estado = ESTADOS.has(item.status) ? item.status : "pending";
      // Un cierre inesperado no deja tareas colgadas en "running".
      if (estado === "running") estado = "pending";
      salida.push({
        id,
        type: tipo,
        label: recortar(item.label || tipo, MAX_LABEL),
        payload,
        runAt,
        repeatMinutes: normalizarRepeticion(item.repeatMinutes),
        status: estado,
        createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : runAt,
        lastRunAt: typeof item.lastRunAt === "string" ? item.lastRunAt : null,
        lastError: item.lastError ? recortar(item.lastError, 300) : null,
      });
      if (salida.length >= MAX_TAREAS) break;
    }
    return salida.sort((a, b) => a.runAt - b.runAt);
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* la cola no es crítica */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(
        temporal,
        JSON.stringify({ version: 1, tasks: this.tasks }, null, 2),
        "utf8",
      );
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* best-effort: no se bloquea la app */
    }
  }

  add(entrada = {}, now = Date.now()) {
    const tipo = TIPOS.has(entrada.type) ? entrada.type : null;
    if (!tipo) throw new Error("tipo_invalido");
    const payload = normalizarPayload(tipo, entrada.payload);
    if (!payload) throw new Error("payload_invalido");
    const runAt = normalizarRunAt(entrada.runAt);
    if (!runAt) throw new Error("fecha_invalida");
    if (this.tasks.length >= MAX_TAREAS) {
      const terminadas = this.tasks
        .filter((tarea) => tarea.status === "done" || tarea.status === "cancelled")
        .sort((a, b) => a.runAt - b.runAt)[0];
      if (!terminadas) throw new Error("cola_llena");
      this.tasks = this.tasks.filter((tarea) => tarea.id !== terminadas.id);
    }
    const tarea = {
      id: this.idFactory(),
      type: tipo,
      label: recortar(entrada.label || labelPorDefecto(tipo, payload), MAX_LABEL),
      payload,
      runAt,
      repeatMinutes: normalizarRepeticion(entrada.repeatMinutes),
      status: "pending",
      createdAt: Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now(),
      lastRunAt: null,
      lastError: null,
    };
    this.tasks.push(tarea);
    this.tasks.sort((a, b) => a.runAt - b.runAt);
    this.persistir();
    return tareaPublica(tarea);
  }

  list({ limit = 100, incluirTerminadas = true } = {}) {
    const tope = Number.isFinite(Number(limit))
      ? Math.max(1, Math.min(MAX_TAREAS, Math.floor(Number(limit))))
      : 100;
    return this.tasks
      .filter((tarea) => incluirTerminadas || tarea.status === "pending")
      .slice(0, tope)
      .map(tareaPublica);
  }

  cancel(id) {
    const tarea = this.tasks.find((item) => item.id === String(id || ""));
    if (!tarea || tarea.status !== "pending") return false;
    tarea.status = "cancelled";
    this.persistir();
    return true;
  }

  due(now = Date.now()) {
    return this.tasks
      .filter((tarea) => tarea.status === "pending" && tarea.runAt <= now)
      .sort((a, b) => a.runAt - b.runAt)
      .map(tareaPublica);
  }

  completar(tarea, now) {
    if (tarea.repeatMinutes) {
      let siguiente = tarea.runAt + tarea.repeatMinutes * 60_000;
      while (siguiente <= now) siguiente += tarea.repeatMinutes * 60_000;
      tarea.runAt = siguiente;
      tarea.status = "pending";
    } else {
      tarea.status = "done";
    }
    tarea.lastRunAt = new Date(now).toISOString();
    tarea.lastError = null;
  }

  /**
   * Ejecuta en orden las tareas vencidas. `ejecutar` es el único punto de
   * efecto (lo inyecta main); el store no conoce navegador, red ni código.
   */
  async processDue(now = Date.now(), ejecutar) {
    if (typeof ejecutar !== "function") throw new Error("ejecutor_requerido");
    if (this.procesando) return { omitido: true, resultados: [] };
    this.procesando = true;
    const resultados = [];
    try {
      let siguiente = this.tasks
        .filter((tarea) => tarea.status === "pending" && tarea.runAt <= now)
        .sort((a, b) => a.runAt - b.runAt)[0];
      while (siguiente) {
        const tarea = siguiente;
        tarea.status = "running";
        this.persistir();
        try {
          await ejecutar(tareaPublica(tarea));
          this.completar(tarea, now);
          resultados.push({ id: tarea.id, label: tarea.label, type: tarea.type, ok: true });
        } catch (error) {
          tarea.status = "failed";
          tarea.lastRunAt = new Date(now).toISOString();
          tarea.lastError = recortar(error?.message || error || "error", 300);
          resultados.push({
            id: tarea.id,
            label: tarea.label,
            type: tarea.type,
            ok: false,
            error: tarea.lastError,
          });
        }
        this.persistir();
        siguiente = this.tasks
          .filter((item) => item.status === "pending" && item.runAt <= now)
          .sort((a, b) => a.runAt - b.runAt)[0];
      }
    } finally {
      this.procesando = false;
    }
    return { omitido: false, resultados };
  }
}

function labelPorDefecto(tipo, payload) {
  if (tipo === "open_url") return `Abrir ${payload.url}`;
  if (tipo === "search") return `Buscar “${payload.query}”`;
  return payload.message;
}

module.exports = {
  SchedulerStore,
  TIPOS,
  MAX_TAREAS,
  MAX_REPETICION_MINUTOS,
};
