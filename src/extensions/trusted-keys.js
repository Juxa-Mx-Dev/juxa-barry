"use strict";

/**
 * Claves públicas de publicadores confiables (keyId -> PEM SPKI Ed25519).
 * Rotar = añadir una nueva y retirar la anterior en una versión posterior.
 * La clave privada nunca vive en el repo (secreto JUXY_EXT_SIGNING_KEY_STAGING).
 */
const CLAVES_CONFIABLES = Object.freeze({
  "juxy-staging-1": `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA67wUIgD1XrNCRFxJ7HnopUdKFjLb9nulLNB/RtwDUrc=
-----END PUBLIC KEY-----
`,
});

module.exports = { CLAVES_CONFIABLES };
