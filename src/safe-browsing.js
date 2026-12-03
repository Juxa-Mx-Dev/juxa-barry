"use strict";

/**
 * Barry Safe — motor propio de reputación de URLs (clean-room).
 *
 * No depende de Google Safe Browsing ni de una API key: se alimenta de listas
 * públicas abiertas (URLhaus, OpenPhish, StevenBlack hosts) y de heurísticas
 * locales. Marca, bloquea y avisa sin enviar la URL a nadie.
 *
 * Reglas:
 * - Fail-open: si la actualización falla, la protección local sigue activa.
 * - Solo datos públicos; sin telemetría; sin PII.
 * - El dominio se evalúa por host exacto, subdominio y heurística (IDN, IP,
 *   userinfo, TLD de abuso, lookalike de marca).
 */

const fs = require("node:fs");
const path = require("node:path");

const FEEDS = [
  { id: "urlhaus", url: "https://urlhaus.abuse.ch/downloads/csv_recent/", formato: "csv-urlhaus" },
  { id: "openphish", url: "https://openphish.com/feed.txt", formato: "lineas" },
  { id: "stevenblack", url: "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts", formato: "hosts" },
];

const MARCAS = [
  "google", "gmail", "youtube", "facebook", "instagram", "whatsapp", "apple", "icloud",
  "microsoft", "outlook", "office", "amazon", "netflix", "paypal", "binance", "bbva",
  "santander", "banorte", "hsbc", "juxa", "jxmail", "barry", "sat", "gob",
];

const TLDS_ABUSO = new Set([
  "zip", "mov", "tk", "ml", "ga", "cf", "gq", "top", "xyz", "work", "click",
  "link", "loan", "men", "review", "country", "kim", "party", "gdn", "stream",
  "download", "racing", "win", "bid", "vip", "icu", "buzz", "rest", "cyou",
]);

const TTL_MS = 6 * 60 * 60 * 1000;

function normalizarHost(valor) {
  return String(valor || "").trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

function hostDeUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return { host: normalizarHost(u.hostname), protocolo: u.protocol, userinfo: Boolean(u.username || u.password), puerto: u.port };
  } catch {
    return null;
  }
}

function levenshtein(a, b) {
  const s = String(a);
  const t = String(b);
  if (s === t) return 0;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= t.length; j += 1) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1)));
    }
    prev = cur;
  }
  return prev[t.length];
}

function esIp(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

function etiquetasSospechosas(host) {
  // IDN/punycode, userinfo ya se revisa aparte; aquí mixtura de scripts.
  if (host.includes("xn--")) return "idn_punycode";
  if (/[а-яё]/i.test(host) && /[a-z]/i.test(host)) return "mixtura_scripts";
  return null;
}

function lookalikeDeMarca(host) {
  const etiqueta = host.split(".")[0] || "";
  for (const marca of MARCAS) {
    if (etiqueta === marca) continue;
    if (levenshtein(etiqueta, marca) <= 1 && etiqueta.length > 3) return marca;
    // paypa1, g00gle, micr0soft: sustitución de letras por números.
    const normalizada = etiqueta.replace(/0/g, "o").replace(/1/g, "l").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
    if (normalizada !== etiqueta && (normalizada === marca || levenshtein(normalizada, marca) <= 1)) return marca;
  }
  return null;
}

function analizar(url, listas) {
  const destino = hostDeUrl(url);
  if (!destino) return { veredicto: "permitido", motivo: "no_http" };
  const { host, userinfo, puerto } = destino;

  if (listas.bloqueados.has(host)) return { veredicto: "bloqueado", motivo: "lista", host };
  for (const bloqueado of listas.bloqueados) {
    if (host.endsWith(`.${bloqueado}`)) return { veredicto: "bloqueado", motivo: "lista_subdominio", host };
  }
  if (listas.permisos.has(host)) return { veredicto: "permitido", motivo: "allowlist", host };

  if (userinfo) return { veredicto: "sospechoso", motivo: "userinfo", host };
  if (esIp(host)) return { veredicto: "sospechoso", motivo: "ip_literal", host };
  if (puerto && puerto !== "80" && puerto !== "443") return { veredicto: "sospechoso", motivo: "puerto", host };
  const idn = etiquetasSospechosas(host);
  if (idn) return { veredicto: "sospechoso", motivo: idn, host };
  const tld = host.split(".").pop();
  if (TLDS_ABUSO.has(tld)) return { veredicto: "sospechoso", motivo: "tld_abuso", host };
  const marca = lookalikeDeMarca(host);
  if (marca) return { veredicto: "sospechoso", motivo: `lookalike_${marca}`, host };
  if (host.split(".").length > 5) return { veredicto: "sospechoso", motivo: "demasiados_subdominios", host };
  return { veredicto: "permitido", motivo: "sin_lista", host };
}

class SafeBrowsing {
  constructor({ dir, fetchImpl = globalThis.fetch, feeds = FEEDS, ttlMs = TTL_MS, ahora = () => Date.now() } = {}) {
    this.dir = dir;
    this.fetchImpl = fetchImpl;
    this.feeds = feeds;
    this.ttlMs = ttlMs;
    this.ahora = ahora;
    this.listas = { bloqueados: new Set(), permisos: new Set() };
    this.estado = { actualizado: null, fuentes: {}, totalBloqueados: 0, error: null };
    this.timer = null;
  }

  rutaCache() {
    return path.join(this.dir, "safe-browsing.json");
  }

  cargar() {
    try {
      const crudo = JSON.parse(fs.readFileSync(this.rutaCache(), "utf8"));
      if (Array.isArray(crudo.bloqueados)) this.listas.bloqueados = new Set(crudo.bloqueados.map(normalizarHost));
      if (Array.isArray(crudo.permisos)) this.listas.permisos = new Set(crudo.permisos.map(normalizarHost));
      this.estado = { ...this.estado, ...(crudo.estado || {}) };
    } catch {
      // Sin caché: listas vacías, heurísticas activas.
    }
    return this.estado;
  }

  guardar() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(
        this.rutaCache(),
        JSON.stringify({
          bloqueados: [...this.listas.bloqueados],
          permisos: [...this.listas.permisos],
          estado: this.estado,
        }),
      );
    } catch {
      // Fail-open: si no se puede persistir, la sesión sigue con lo cargado.
    }
  }

  parsear(formato, texto) {
    const hosts = [];
    if (formato === "lineas") {
      for (const linea of String(texto).split(/\r?\n/)) {
        const limpio = linea.trim();
        if (!limpio || limpio.startsWith("#")) continue;
        const destino = hostDeUrl(limpio);
        if (destino) hosts.push(destino.host);
      }
    } else if (formato === "hosts") {
      for (const linea of String(texto).split(/\r?\n/)) {
        const limpio = linea.trim();
        if (!limpio || limpio.startsWith("#")) continue;
        const partes = limpio.split(/\s+/);
        const host = partes[0] === "0.0.0.0" || partes[0] === "127.0.0.1" ? partes[1] : null;
        if (host && host !== "localhost" && !host.includes("localhost")) hosts.push(normalizarHost(host));
      }
    } else if (formato === "csv-urlhaus") {
      for (const linea of String(texto).split(/\r?\n/)) {
        if (!linea || linea.startsWith("#")) continue;
        const m = linea.match(/https?:\/\/[^",]+/);
        if (!m) continue;
        const destino = hostDeUrl(m[0]);
        if (destino) hosts.push(destino.host);
      }
    }
    return hosts;
  }

  async actualizar() {
    let total = 0;
    const fuentes = {};
    for (const feed of this.feeds) {
      try {
        const respuesta = await this.fetchImpl(feed.url, { headers: { "user-agent": "BarrySafe/1.0 (+https://juxa.io)" } });
        if (!respuesta?.ok) throw new Error(`http ${respuesta?.status}`);
        const texto = await respuesta.text();
        const hosts = this.parsear(feed.formato, texto);
        for (const host of hosts) this.listas.bloqueados.add(host);
        total += hosts.length;
        fuentes[feed.id] = { ok: true, hosts: hosts.length };
      } catch (error) {
        fuentes[feed.id] = { ok: false, error: String(error?.message || error).slice(0, 120) };
      }
    }
    this.estado = {
      actualizado: new Date(this.ahora()).toISOString(),
      fuentes,
      totalBloqueados: this.listas.bloqueados.size,
      error: Object.values(fuentes).every((f) => !f.ok) ? "todas_las_fuentes_fallaron" : null,
    };
    this.guardar();
    return this.estado;
  }

  iniciar({ intervaloMs = this.ttlMs } = {}) {
    this.cargar();
    void this.actualizar();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => void this.actualizar(), intervaloMs);
    if (typeof this.timer.unref === "function") this.timer.unref();
    return this.estado;
  }

  detener() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  evaluar(url) {
    return analizar(url, this.listas);
  }

  permitir(host) {
    const h = normalizarHost(host);
    if (h) {
      this.listas.permisos.add(h);
      this.guardar();
    }
  }
}

module.exports = { SafeBrowsing, analizar, FEEDS, normalizarHost, hostDeUrl, TLDS_ABUSO };
