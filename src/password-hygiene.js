"use strict";

/**
 * Higiene de contraseñas (puro). Recibe ítems YA descifrados localmente (el
 * servidor nunca ve plaintext). Detecta: antigüedad, reutilización y debilidad.
 * El recordatorio en UI y la migración de timestamps son el paso de integración.
 */

const CLASES = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/];
const ORDEN_FUERZA = ["débil", "media", "fuerte", "muy fuerte"];

function fortaleza(password) {
  const p = String(password || "");
  const clases = CLASES.filter((re) => re.test(p)).length;
  const bits = Math.round(p.length * Math.log2(clases >= 3 ? 72 : 62));
  if (bits >= 100) return "muy fuerte";
  if (bits >= 70) return "fuerte";
  if (bits >= 50) return "media";
  return "débil";
}

function diagnosticarHygiene(items, { ahora = Date.now(), maxDias = 180, minFuerza = "media" } = {}) {
  const lista = Array.isArray(items) ? items : [];
  const alertas = [];
  const porPassword = new Map();
  const minIdx = Math.max(0, ORDEN_FUERZA.indexOf(minFuerza));

  for (const it of lista) {
    if (!it || typeof it !== "object") continue;
    const id = String(it.id || it.origin || "");
    if (!id) continue;
    const t = Number(it.updatedAt || it.createdAt || 0);
    if (t && ahora - t > maxDias * 86400000) alertas.push({ id, tipo: "antigua" });
    if (typeof it.password === "string" && it.password) {
      if (ORDEN_FUERZA.indexOf(fortaleza(it.password)) < minIdx) alertas.push({ id, tipo: "debil" });
      const arr = porPassword.get(it.password) || [];
      arr.push(id);
      porPassword.set(it.password, arr);
    }
  }
  for (const ids of porPassword.values()) {
    if (ids.length > 1) for (const id of ids) alertas.push({ id, tipo: "reutilizada" });
  }
  return alertas;
}

function resumenHygiene(alertas) {
  const porTipo = {};
  for (const a of Array.isArray(alertas) ? alertas : []) porTipo[a.tipo] = (porTipo[a.tipo] || 0) + 1;
  return { total: Array.isArray(alertas) ? alertas.length : 0, porTipo };
}

module.exports = { fortaleza, diagnosticarHygiene, resumenHygiene };
