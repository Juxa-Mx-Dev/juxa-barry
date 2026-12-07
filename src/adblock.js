"use strict";

/**
 * Barry Adblock — bloqueo de subrecursos (publicidad y rastreadores).
 *
 * Lista curada propia (clean-room): solo redes de publicidad/rastreo de
 * dominio público, ensamblada a mano; no se copia EasyList/AdGuard/DuckDuckGo
 * ni ninguna lista con licencia. Sin red, sin telemetría, sin PII.
 *
 * Presupuesto de performance: los hosts viven en un `Set` (O(1)) y la
 * comprobación de subdominio camina las etiquetas del host (≤ ~10 pasos).
 * No se escanean listas enteras por petición.
 */

// Sufijos de dominio: bloquean el host exacto y cualquier subdominio.
// Cada entrada es una red de anuncios/rastreo conocida y sin ambigüedad.
const SUFIJOS_ADS = [
  // Google ad/analytics
  "doubleclick.net", "googlesyndication.com", "googleadservices.com",
  "googletagmanager.com", "googletagservices.com", "google-analytics.com",
  "adservice.google.com", "pagead2.googlesyndication.com",
  // Exchange / SSP / DSP
  "adnxs.com", "adsrvr.org", "advertising.com", "rubiconproject.com",
  "pubmatic.com", "openx.net", "indexww.com", "casalemedia.com",
  "criteo.com", "criteo.net", "bidswitch.net", "sharethrough.com",
  "smartadserver.com", "adform.net", "yieldmo.com", "triplelift.com",
  "sovrn.com", "zedo.com", "moatads.com", "doubleverify.com",
  "integralads.com", "simpli.fi", "yieldlab.net", "33across.com",
  // Content recommendation / native ads
  "taboola.com", "outbrain.com", "revcontent.com", "mgid.com",
  // Measurement / analytics / heatmaps
  "scorecardresearch.com", "quantserve.com", "chartbeat.com", "hotjar.com",
  "hotjar.io", "fullstory.com", "mixpanel.com", "amplitude.com",
  "mouseflow.com", "crazyegg.com", "clicktale.net", "clarity.ms",
  "segment.io", "segment.com", "matomo.cloud",
  // Social SDK trackers
  "connect.facebook.net", "analytics.tiktok.com", "bat.bing.com",
  // Amazon ads
  "amazon-adsystem.com", "media.net",
];

// Hosts exactos (bloquean solo el host literal, sin subdominios).
const HOSTS_EXACTOS = new Set([
  "mc.yandex.ru", "mc.yandex.com",
]);

const SUFIJOS = new Set(SUFIJOS_ADS.map((h) => h.replace(/\.$/, "").toLowerCase()));

function hostDeUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.replace(/\.$/, "").toLowerCase();
  } catch {
    return null;
  }
}

function hostBloqueado(host) {
  if (!host) return false;
  if (HOSTS_EXACTOS.has(host)) return true;
  const etiquetas = host.split(".");
  // Comprueba el host completo y sus sufijos progresivos
  // (p.ej. ad.doubleclick.net -> doubleclick.net).
  for (let i = 0; i < etiquetas.length; i += 1) {
    if (SUFIJOS.has(etiquetas.slice(i).join("."))) return true;
  }
  return false;
}

/**
 * Evalúa si un subrecurso debe bloquearse. Devuelve `{ bloqueado, host, motivo }`.
 */
function evaluarSubrecurso(url) {
  const host = hostDeUrl(url);
  if (!host) return { bloqueado: false, host: null, motivo: "no_http" };
  if (hostBloqueado(host)) return { bloqueado: true, host, motivo: "ad_tracker" };
  return { bloqueado: false, host, motivo: null };
}

/** Total de entradas (para el panel de estado y la documentación). */
function tamano() {
  return SUFIJOS.size + HOSTS_EXACTOS.size;
}

module.exports = { evaluarSubrecurso, hostBloqueado, hostDeUrl, tamano, SUFIJOS, HOSTS_EXACTOS };
