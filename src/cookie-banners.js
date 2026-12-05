"use strict";

/**
 * Bloqueo de banners de cookies (clean-room). Oculta contenedores de
 * consentimiento comunes por CSS (sin ejecutar scripts de terceros).
 * Lista propia: selectores genéricos + gestores conocidos (se ocultan, no se copian).
 */

const SELECTORES = [
  // Genéricos por atributo (id/clase con "cookie"/"consent").
  '[id*="cookie" i][class*="banner" i]',
  '[class*="cookie-banner" i]',
  '[class*="cookie-consent" i]',
  '[id*="cookie-consent" i]',
  '[class*="consent-banner" i]',
  '[aria-label*="cookie" i]',
  // Gestores de consentimiento conocidos (ocultar su overlay).
  "#onetrust-banner-sdk",
  "#onetrust-consent-sdk",
  ".onetrust-pc-dark-filter",
  "#CybotCookiebotDialog",
  "#cookieNotices",
  "#gdpr-banner",
  ".cc-window",
];

function cssOcultarCookies(selectores = SELECTORES) {
  if (!Array.isArray(selectores) || !selectores.length) return "";
  return `${selectores.join(",\n")} { display: none !important; }`;
}

module.exports = { SELECTORES, cssOcultarCookies };
