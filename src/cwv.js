"use strict";

/**
 * Barry CWV de campo — Core Web Vitals locales con consentimiento explícito.
 *
 * Por defecto DESACTIVADO. Solo se recopilan cuando el usuario activa el
 * ajuste "Rendimiento de campo" (Ajustes → Rendimiento). Las muestras se
 * agregan por origen y se guardan en disco local: sin red, sin telemetría,
 * sin PII (solo el origen + valores de tiempo). No es CrUX; es una métrica
 * de campo local para el usuario.
 *
 * Funciones puras + un store mínimo de persistencia JSON. Se prueban en
 * `cwv.test.js`.
 */

const fs = require("node:fs");
const path = require("node:path");

const METRICAS = ["ttfb", "fcp", "lcp", "cls", "inp"];
const MAX_MUESTRAS = 200;

function muestrasVacia() {
  return { n: 0, suma: 0, valores: [] };
}

/** Añade una muestra a un agregado por métrica (devuelve el agregado mutado). */
function registrarMuestra(agregado, metrica, valor) {
  const v = Number(valor);
  if (!METRICAS.includes(metrica) || !Number.isFinite(v) || v < 0) return agregado;
  const m = agregado[metrica] || muestrasVacia();
  m.n += 1;
  m.suma += v;
  m.valores.push(v);
  if (m.valores.length > MAX_MUESTRAS) m.valores.shift();
  agregado[metrica] = m;
  return agregado;
}

function p75(valores) {
  if (!Array.isArray(valores) || !valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const idx = Math.min(ordenados.length - 1, Math.ceil(0.75 * ordenados.length) - 1);
  return ordenados[idx];
}

function redondear(v) {
  return Math.round((v ?? 0) * 10) / 10;
}

/** Resume un agregado por origen a `{ ttfb: {n, media, p75}, ... }`. */
function resumenOrigen(agregado) {
  const salida = {};
  for (const metrica of METRICAS) {
    const m = agregado[metrica];
    if (!m || !m.n) continue;
    salida[metrica] = { n: m.n, media: redondear(m.suma / m.n), p75: redondear(p75(m.valores)) };
  }
  return salida;
}

/** Valida una muestra cruda y devuelve solo métricas numéricas válidas. */
function parsearMuestra(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const salida = {};
  for (const metrica of METRICAS) {
    const v = Number(input[metrica]);
    if (Number.isFinite(v) && v >= 0) salida[metrica] = v;
  }
  return Object.keys(salida).length ? salida : null;
}

function origenDeUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === "http:" || u.protocol === "https:") return u.origin;
  } catch {
    /* url no válida */
  }
  return null;
}

// Medición inyectada en la página (corre en el mundo principal vía
// executeJavaScript). Devuelve una promesa con la muestra tras un corte
// breve para capturar LCP/CLS iniciales. Sin red, sin PII.
const MEDICION_SRC = `(() => new Promise((resolve) => {
  const out = { ttfb: 0, fcp: 0, lcp: 0, cls: 0, inp: 0 };
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && nav.responseStart > 0) out.ttfb = nav.responseStart;
  } catch {}
  try {
    const paint = performance.getEntriesByName('first-contentful-paint');
    if (paint.length) out.fcp = paint[0].startTime;
    else {
      const obs = new PerformanceObserver((list) => {
        const e = list.getEntries().find((x) => x.name === 'first-contentful-paint');
        if (e) { out.fcp = e.startTime; obs.disconnect(); }
      });
      obs.observe({ type: 'paint', buffered: true });
    }
  } catch {}
  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      if (entries.length) out.lcp = entries[entries.length - 1].startTime;
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    const clsObs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) out.cls += e.value;
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
  } catch {}
  setTimeout(() => resolve(out), 1200);
}))()`;

class CWVStore {
  constructor(filePath) {
    if (!filePath) throw new Error("CWVStore requiere un filePath");
    this.filePath = filePath;
    this.data = {};
    this.cargar();
  }

  cargar() {
    try {
      const crudo = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.data = crudo && typeof crudo === "object" && !Array.isArray(crudo) ? crudo : {};
    } catch {
      this.data = {};
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(temporal, JSON.stringify(this.data), "utf8");
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* best-effort */
    }
  }

  registrar(origen, muestra) {
    const limpia = parsearMuestra(muestra);
    if (!origen || !limpia) return false;
    const agregado = this.data[origen] || {};
    for (const [metrica, valor] of Object.entries(limpia)) {
      registrarMuestra(agregado, metrica, valor);
    }
    this.data[origen] = agregado;
    this.persistir();
    return true;
  }

  resumen() {
    return Object.entries(this.data).map(([origen, agregado]) => ({
      origen,
      metricas: resumenOrigen(agregado),
    }));
  }

  limpiar() {
    this.data = {};
    this.persistir();
  }
}

module.exports = {
  METRICAS,
  MAX_MUESTRAS,
  registrarMuestra,
  p75,
  resumenOrigen,
  parsearMuestra,
  origenDeUrl,
  MEDICION_SRC,
  CWVStore,
};
