"use strict";

/**
 * Gating de la superficie de anuncio en la nueva pestaña (patrón Edge/Brave):
 * opt-in del usuario + nunca para planes de pago. House ads (promoción propia de
 * Juxy) para no inventar inventario; el serving de terceros vive en main.
 */
const PLANES_DE_PAGO = new Set(["pro", "business", "enterprise"]);

function esPlanDePago(plan) {
  return PLANES_DE_PAGO.has(String(plan || "free").toLowerCase());
}

function debeMostrarPatrocinado({ enabled, plan } = {}) {
  return enabled === true && !esPlanDePago(plan);
}

module.exports = { debeMostrarPatrocinado, esPlanDePago, PLANES_DE_PAGO };
