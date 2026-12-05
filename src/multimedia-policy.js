"use strict";

/**
 * Política de multimedia (puro). Decide si un vídeo permite descarga (sin DRM,
 * mismo origen) y valida formatos de subtítulos. Sin red.
 */

function permiteDescargaVideo(info) {
  if (!info || typeof info !== "object") return false;
  if (info.drm === true) return false; // DRM no descargable
  if (info.mismoOrigen !== true) return false; // solo mismo origen
  return true;
}

function formatoSubtitulo(ext) {
  const e = String(ext || "").toLowerCase().replace(/^\./, "");
  return ["vtt", "srt"].includes(e) ? e : null;
}

module.exports = { permiteDescargaVideo, formatoSubtitulo };
