"use strict";

/**
 * Utilidades puras de descargas (sin DOM, sin Electron, sin red).
 * Cargable por require (main/tests) y por <script> en el shell (renderer).
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.BarryDownloadsUi = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const ETIQUETAS_ESTADO = {
    downloading: "Descargando",
    paused: "Pausada",
    completed: "Completada",
    failed: "Fallida",
    cancelled: "Cancelada",
  };

  function formatearBytes(bytes) {
    if (bytes === null || bytes === undefined || bytes === "") return "";
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) return "";
    if (n < 1024) return `${n} B`;
    const unidades = ["KB", "MB", "GB", "TB"];
    let valor = n;
    let indice = -1;
    do {
      valor /= 1024;
      indice += 1;
    } while (valor >= 1024 && indice < unidades.length - 1);
    return `${valor.toFixed(valor >= 100 ? 0 : 1)} ${unidades[indice]}`;
  }

  function progresoDescarga(recibido, total) {
    const t = Number(total);
    const r = Number(recibido);
    if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(r)) return null;
    return Math.max(0, Math.min(100, Math.round((r / t) * 100)));
  }

  function etiquetaEstado(status) {
    return ETIQUETAS_ESTADO[status] || status;
  }

  return { formatearBytes, progresoDescarga, etiquetaEstado, ETIQUETAS_ESTADO };
});
