"use strict";

/**
 * Ranking JUXA Search (clean-room, sin copiar motores de terceros).
 *
 * Señales: rerank del motor, autoridad, match de consulta, frescura, confianza
 * de fuente e intención. Dedupe por URL/título, diversidad máx. 2 por dominio.
 * No reemplaza al motor: lo posiciona.
 */

const precision = require("./search-precision");

const LEGAL = /\b(contrato|demanda|ley|c[oó]digo|jurisprudencia|arrendamiento|despido|amparo|notar[ií]a|abogad[oa]|legal|cl[aá]usula)\b/i;
const SALUD = /\b(s[ií]ntomas?|enfermedad|medicamento|dosis|salud|m[eé]dic[oa]|cl[ií]nica|terapia)\b/i;
const FINANZAS = /\b(inversi[oó]n|cr[eé]dito|hipoteca|finanzas|banco|seguro|inter[eé]s|cfdi)\b/i;
const LOCAL = /\b(cerca de m[ií]|notar[ií]a|ciudad|colonia|alcald[ií]a|delegaci[oó]n|near me|local)\b/i;
const TRANSACCIONAL = /\b(comprar|precio|cotizaci[oó]n|contratar|reservar|suscripci[oó]n|plan)\b/i;
const NAVEGACIONAL = /\b(juxa|jxmail|deepseek|google|youtube|facebook|amazon|github|opera|brave|harness)\b/i;
const RECIENTE = /\b(2025|2026|actual|hoy|reciente|nuevo)\b/i;

const OFICIAL_JUXA = ["juxa.io", "docs.juxa.io", "jxmail.juxa.io", "barry.juxa.io"];

/** Directorio de destinos oficiales para consultas navegacionales. */
const DIRECTORIO = {
  youtube: "https://www.youtube.com/",
  google: "https://www.google.com/",
  gmail: "https://mail.google.com/",
  facebook: "https://www.facebook.com/",
  instagram: "https://www.instagram.com/",
  whatsapp: "https://web.whatsapp.com/",
  x: "https://x.com/",
  twitter: "https://x.com/",
  tiktok: "https://www.tiktok.com/",
  linkedin: "https://www.linkedin.com/",
  github: "https://github.com/",
  wikipedia: "https://www.wikipedia.org/",
  amazon: "https://www.amazon.com.mx/",
  mercadolibre: "https://www.mercadolibre.com.mx/",
  netflix: "https://www.netflix.com/",
  spotify: "https://open.spotify.com/",
  juxa: "https://juxa.io/",
  jxmail: "https://jxmail.juxa.io/",
  barry: "https://barry.juxa.io/",
  scjn: "https://www.scjn.gob.mx/",
  corteidh: "https://www.corteidh.or.cr/",
  dof: "https://www.dof.gob.mx/",
  sat: "https://www.sat.gob.mx/",
  ine: "https://www.ine.mx/",
  cndh: "https://www.cndh.org.mx/",
  banxico: "https://www.banxico.org.mx/",
  profeco: "https://www.profeco.gob.mx/",
  imss: "https://www.imss.gob.mx/",
  issste: "https://www.issste.gob.mx/",
  inegi: "https://www.inegi.org.mx/",
  inai: "https://www.inai.org.mx/",
  condusef: "https://www.condusef.gob.mx/",
  cofepris: "https://www.gob.mx/cofepris",
  diputados: "https://www.diputados.gob.mx/",
  senado: "https://www.senado.gob.mx/",
  presidencia: "https://www.gob.mx/presidencia",
  economia: "https://www.gob.mx/se",
  salud: "https://www.gob.mx/salud",
  conahcyt: "https://conahcyt.mx/",
  guardia: "https://www.gob.mx/guardia-nacional",
  sre: "https://www.gob.mx/sre",
  fgr: "https://www.gob.mx/fgr",
  shcp: "https://www.gob.mx/shcp",
};

function sitioOficialDeConsulta(query) {
  // Entidad por prefijo/typo/alias ("you tube", "yotube", "yt").
  const entidad = precision.entidadDe(query);
  if (entidad) {
    return {
      titulo: entidad.titulo,
      url: entidad.url,
      host: entidad.host,
      confianza: entidad.confianza,
    };
  }
  for (const token of tokensDe(query)) {
    const url = DIRECTORIO[token];
    if (!url) continue;
    let host = token;
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* noop */ }
    return { titulo: token.charAt(0).toUpperCase() + token.slice(1), url, host };
  }
  return null;
}
const CONFIANZA = ["gob", "gov", "edu", "org", "gob.mx", "edu.mx", "org.mx"];
/* Tickers/portales financieros que secuestran siglas oficiales (SCJN, etc.). */
const HOSTS_TICKER = /(^|\.)(portfolioslab|investing|marketwatch|bloomberg|finance\.yahoo|stockanalysis|tipranks|nasdaq|nyse|barchart|morningstar|stockanalysis|wsj|cnbc)\./i;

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

// Escrituras para segmentar idioma sin depender de un modelo: si la consulta
// es latina, un resultado en otra escritura se demota (no se borra) y no
// alimenta el AI Overview. Si la consulta comparte escritura, no hay castigo.
const ESCRITURAS = [
  ["devanagari", /[\u0900-\u097F]/],
  ["arabe", /[\u0600-\u06FF\u0750-\u077F]/],
  ["hebreo", /[\u0590-\u05FF]/],
  ["japones", /[\u3040-\u30FF]/],
  ["hangul", /[\uAC00-\uD7AF]/],
  ["han", /[\u4E00-\u9FFF]/],
  ["cirilico", /[\u0400-\u04FF]/],
  ["griego", /[\u0370-\u03FF]/],
  ["tailandes", /[\u0E00-\u0E7F]/],
];

function escrituraDe(texto) {
  const s = String(texto || "");
  for (const [nombre, regex] of ESCRITURAS) {
    if (regex.test(s)) return nombre;
  }
  return "latina";
}

function esOficialJuxa(url) {
  const d = dominioDe(url);
  return OFICIAL_JUXA.some((x) => d === x || d.endsWith(`.${x}`));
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
  const porEntidad = precision.intencion(query);
  if (porEntidad !== "informacional") return porEntidad;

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

function scoreResultado(
  resultado,
  { intencion, tokens, maxMotor, quiereReciente, escrituraConsulta, entidadOficial },
) {
  const titulo = String(resultado.titulo ?? resultado.title ?? "");
  const extracto = String(resultado.extracto ?? resultado.content ?? resultado.resumen ?? resultado.snippet ?? "");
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
  const oficial = esOficialJuxa(resultado.url);
  const hostEntidad = Boolean(entidadOficial?.host) &&
    (dominio === entidadOficial.host || dominio.endsWith(`.${entidadOficial.host}`));
  const tickerSecuestra = Boolean(entidadOficial) && !hostEntidad && HOSTS_TICKER.test(dominio);
  const bonusEntidad = hostEntidad ? 0.9 : 0;
  const castigoTicker = tickerSecuestra ? 0.6 : 0;
  const escritura = escrituraDe(`${titulo} ${extracto}`);
  const desajusteIdioma = escrituraConsulta === "latina" && escritura !== "latina";
  const dominioConfiable = CONFIANZA.some((s) => dominio === s || dominio.endsWith(`.${s}`));
  const confianza =
    (intencion === "navegacional" && oficial) ||
    dominioConfiable ||
    autoridad >= 8
      ? 1
      : 0;
  const bonus =
    intencion === "navegacional" && oficial
      ? 0.6
      : intencion === "legal" && dominioConfiable
        ? 0.15
        : 0;
  const score =
    0.35 * motorNorm +
    0.25 * autoridadNorm +
    0.2 * match +
    0.1 * fresh +
    0.1 * confianza +
    bonus +
    bonusEntidad -
    castigoTicker -
    (desajusteIdioma ? 0.22 : 0);
  return { score, motorNorm, match, fresh, escritura, desajusteIdioma, oficial, hostEntidad };
}

function rankearResultados(resultados, query) {
  const lista = Array.isArray(resultados) ? resultados : [];
  const intencion = clasificarIntencion(query);
  const entidadOficial = sitioOficialDeConsulta(query);
  const tokens = tokensDe(query);
  const quiereReciente = RECIENTE.test(String(query || ""));
  const escrituraConsulta = escrituraDe(query);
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
    // Una sigla oficial (SCJN, Corte IDH) no debe ser secuestrada por un
    // portal de tickers/finanzas. Se excluye de la lista, no se reordena.
    if (entidadOficial && HOSTS_TICKER.test(dominio)) continue;
    const usados = porDominio.get(dominio) ?? 0;
    if (usados >= 2) continue;
    urls.add(url);
    titulos.add(titulo);
    porDominio.set(dominio, usados + 1);
    const { score, escritura, desajusteIdioma, oficial, hostEntidad } = scoreResultado(resultado, {
      intencion,
      tokens,
      maxMotor,
      quiereReciente,
      escrituraConsulta,
      entidadOficial,
    });
    seleccionados.push({
      ...resultado,
      url,
      escritura,
      desajusteIdioma,
      oficial: oficial || hostEntidad,
      _score: score,
      _indice: indice,
    });
  }

  seleccionados.sort((a, b) => b._score - a._score || a._indice - b._indice);
  return {
    intencion,
    oficial: sitioOficialDeConsulta(query),
    resultados: seleccionados.map((r, i) => {
      const { _score, _indice, ...resto } = r;
      // Normaliza el contrato del BFF ({results:[{title,url,content,date,authority}]})
      // al modelo de la app ({titulo,url,extracto,sitio,fecha,autoridad}).
      return {
        ...resto,
        titulo: String(resto.titulo ?? resto.title ?? resto.url ?? ""),
        extracto: String(resto.extracto ?? resto.content ?? resto.snippet ?? resto.resumen ?? ""),
        sitio: String(resto.sitio ?? "").trim() || dominioDe(resto.url),
        fecha: resto.fecha ?? resto.date ?? null,
        autoridad: resto.autoridad ?? resto.authority ?? null,
        posicion: i + 1,
        scoreRanking: Number(_score.toFixed(3)),
      };
    }),
  };
}

module.exports = {
  clasificarIntencion,
  normalizarUrl,
  dominioDe,
  escrituraDe,
  esOficialJuxa,
  sitioOficialDeConsulta,
  rankearResultados,
  frescura,
};
