"use strict";

/**
 * Ranking JUXA Search (clean-room, sin copiar motores de terceros).
 *
 * Señales: rerank del motor, autoridad, match de consulta, frescura, confianza
 * de fuente e intención. Dedupe por URL/título, diversidad máx. 2 por dominio.
 * No reemplaza al motor: lo posiciona.
 */

const LEGAL = /\b(contrato|demanda|ley|c[oó]digo|jurisprudencia|arrendamiento|despido|amparo|notar[ií]a|abogad[oa]|legal|cl[aá]usula)\b/i;
const SALUD = /\b(s[ií]ntomas?|enfermedad|medicamento|dosis|salud|m[eé]dic[oa]|cl[ií]nica|terapia)\b/i;
const FINANZAS = /\b(inversi[oó]n|cr[eé]dito|hipoteca|finanzas|banco|seguro|inter[eé]s|cfdi)\b/i;
const LOCAL = /\b(cerca de m[ií]|notar[ií]a|ciudad|colonia|alcald[ií]a|delegaci[oó]n|near me|local)\b/i;
const TRANSACCIONAL = /\b(comprar|precio|cotizaci[oó]n|contratar|reservar|suscripci[oó]n|plan)\b/i;
const NAVEGACIONAL = /\b(juxa|jxmail|deepseek|google|youtube|facebook|amazon|github|opera|brave|harness)\b/i;
const RECIENTE = /\b(2025|2026|actual|hoy|reciente|nuevo)\b/i;

const OFICIAL_JUXA = ["juxa.io", "docs.juxa.io", "jxmail.juxa.io", "barry.juxa.io"];
const CONFIANZA = [".gob", ".gov", ".edu", ".org"];

function normalizarUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    for (const clave of [...u.searchParams.keys()]) {
      if (/^(utm_|ref|fbclid|gclid|mc_)/i.test(clave)) u.searchParams.delete(clave);
    }
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    const ruta = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.protocol}//${u.hostname}${ruta}${u.search}`;
  } catch {
    return null;
  }
}

function dominioDe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function tokensDe(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

function clasificarIntencion(query) {
  const q = String(query || "").trim();
  if (!q) return "informacional";
  if (NAVEGACIONAL.test(q)) return "navegacional";
  if (LOCAL.test(q)) return "local";
  if (LEGAL.test(q)) return "legal";
  if (SALUD.test(q)) return "salud";
  if (FINANZAS.test(q)) return "finanzas";
  if (TRANSACCIONAL.test(q)) return "transaccional";
  return "informacional";
}

function frescura(fecha, quiereReciente) {
  if (!fecha) return 0.4;
  const t = Date.parse(fecha);
  if (Number.isNaN(t)) return 0.4;
  const dias = (Date.now() - t) / 86_400_000;
  if (dias < 0) return 0.8;
  if (dias <= 30) return 1;
  if (dias <= 365) return quiereReciente ? 0.9 : 0.8;
  return 0.5;
}

function coincide(nombre, url) {
  const d = dominioDe(url);
  return OFICIAL_JUXA.some((x) => d === x || d.endsWith(`.${x}`)) ||
    (nombre && d.includes(String(nombre).toLowerCase().replace(/\s+/g, "")));
}

function scoreResultado(resultado, { intencion, tokens, maxMotor, quiereReciente }) {
  const titulo = String(resultado.titulo ?? resultado.title ?? "");
  const extracto = String(resultado.extracto ?? resultado.resumen ?? resultado.snippet ?? "");
  const motor = Number(resultado.score ?? resultado.rerank_score ?? 0);
  const motorNorm = maxMotor > 0 ? Math.max(0, Math.min(1, motor / maxMotor)) : 0;
  const autoridad = Number(resultado.autoridad ?? resultado.authority ?? 0);
  const autoridadNorm = Math.max(0, Math.min(1, autoridad / 10));
  const texto = `${titulo} ${extracto}`.toLowerCase();
  const match = tokens.length
    ? tokens.filter((t) => texto.includes(t)).length / tokens.length
    : 0;
  const fresh = frescura(resultado.fecha ?? resultado.date ?? null, quiereReciente);
  const dominio = dominioDe(resultado.url);
  const confianza =
    (intencion === "navegacional" && coincide("juxa", resultado.url)) ||
    (intencion === "legal" && CONFIANZA.some((s) => dominio.endsWith(s))) ||
    (intencion === "salud" && CONFIANZA.some((s) => dominio.endsWith(s))) ||
    autoridad >= 8
      ? 1
      : 0;
  const bonus =
    intencion === "navegacional" && coincide("juxa", resultado.url)
      ? 0.25
      : intencion === "legal" && CONFIANZA.some((s) => dominio.endsWith(s))
        ? 0.15
        : 0;
  const score =
    0.35 * motorNorm +
    0.25 * autoridadNorm +
    0.2 * match +
    0.1 * fresh +
    0.1 * confianza +
    bonus;
  return { score, motorNorm, match, fresh };
}

function rankearResultados(resultados, query) {
  const lista = Array.isArray(resultados) ? resultados : [];
  const intencion = clasificarIntencion(query);
  const tokens = tokensDe(query);
  const quiereReciente = RECIENTE.test(String(query || ""));
  const maxMotor = lista.reduce(
    (max, r) => Math.max(max, Number(r.score ?? r.rerank_score ?? 0) || 0),
    0,
  );

  const urls = new Set();
  const titulos = new Set();
  const porDominio = new Map();
  const seleccionados = [];

  for (const [indice, resultado] of lista.entries()) {
    const url = normalizarUrl(resultado.url);
    if (!url) continue;
    const titulo = String(resultado.titulo ?? resultado.title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!titulo || urls.has(url) || titulos.has(titulo)) continue;
    const dominio = dominioDe(url);
    const usados = porDominio.get(dominio) ?? 0;
    if (usados >= 2) continue;
    urls.add(url);
    titulos.add(titulo);
    porDominio.set(dominio, usados + 1);
    const { score } = scoreResultado(resultado, { intencion, tokens, maxMotor, quiereReciente });
    seleccionados.push({ ...resultado, url, _score: score, _indice: indice });
  }

  seleccionados.sort((a, b) => b._score - a._score || a._indice - b._indice);
  return {
    intencion,
    resultados: seleccionados.map((r, i) => {
      const { _score, _indice, ...resto } = r;
      return { ...resto, posicion: i + 1, scoreRanking: Number(_score.toFixed(3)) };
    }),
  };
}

module.exports = {
  clasificarIntencion,
  normalizarUrl,
  dominioDe,
  rankearResultados,
  frescura,
};
