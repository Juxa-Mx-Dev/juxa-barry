"use strict";

/**
 * Política de hibernación de pestañas (core puro). Decide qué pestañas son
 * candidatas a suspender (liberar memoria) según inactividad. La suspensión
 * física (Electron no tiene discard nativo) es un paso aparte; aquí solo se
 * decide el candidato, sin tocar estado.
 */

const INACTIVIDAD_DEFECTO_MS = 30 * 60 * 1000; // 30 min

function esCandidatoHibernacion(tab, ahora, { inactividadMs = INACTIVIDAD_DEFECTO_MS } = {}) {
  if (!tab || typeof tab !== "object") return false;
  if (tab.activa || tab.pinned || tab.privada || tab.reproduciendoMedia) return false;
  if (!Number.isFinite(tab.ultimaActividad)) return false;
  return ahora - tab.ultimaActividad >= inactividadMs;
}

function candidatosHibernacion(tabs, ahora, opts) {
  return (Array.isArray(tabs) ? tabs : []).filter((t) => esCandidatoHibernacion(t, ahora, opts));
}

module.exports = { INACTIVIDAD_DEFECTO_MS, esCandidatoHibernacion, candidatosHibernacion };
