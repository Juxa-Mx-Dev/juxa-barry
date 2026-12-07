"use strict";

/** Comparación numérica de versiones "1.2.3[.4]" (ignora pre-release/build). */
function partes(v) {
  const base = String(v || "").trim().split(/[-+]/)[0];
  if (!/^\d{1,9}(?:\.\d{1,9}){0,3}$/.test(base)) return null;
  return base.split(".").map(Number);
}

/** -1, 0, 1 o null si alguna es inválida. */
function compararVersiones(a, b) {
  const pa = partes(a);
  const pb = partes(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

module.exports = { compararVersiones };
