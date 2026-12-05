"use strict";

/**
 * Política del VPN premium (core puro). Free limitado (diferenciador), Pro/
 * Business ampliado. La infra es un WireGuard en Hetzner (compartido); el costo
 * real es ancho de banda, así que el límite se cuota por GB/mes por plan.
 */

const PLANES = Object.freeze({
  free: { gbMes: 1, servidores: "auto", premium: false },
  pro: { gbMes: 100, servidores: "todos", premium: true },
  business: { gbMes: Infinity, servidores: "todos", premium: true },
});

function limiteVpn(plan) {
  return PLANES[plan] || PLANES.free;
}

function puedeUsarVpn(plan, consumoGb) {
  const limite = limiteVpn(plan);
  const consumo = Number.isFinite(consumoGb) && consumoGb > 0 ? consumoGb : 0;
  if (limite.gbMes === Infinity) return { permitido: true, restanteGb: Infinity, plan: limite };
  const restante = Math.max(0, limite.gbMes - consumo);
  return { permitido: consumo < limite.gbMes, restanteGb: restante, plan: limite };
}

module.exports = { PLANES, limiteVpn, puedeUsarVpn };
