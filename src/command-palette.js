"use strict";

/**
 * Paleta de comandos (core puro). Catálogo de acciones del navegador + filtro
 * para la paleta (Cmd/Ctrl+K). La UI solo busca y llama al handler por id.
 */

const ACCIONES = [
  { id: "nueva-pestana", label: "Nueva pestaña", keywords: "new tab abrir" },
  { id: "cerrar-pestana", label: "Cerrar pestaña", keywords: "close tab" },
  { id: "recargar", label: "Recargar", keywords: "reload refresh" },
  { id: "atras", label: "Atrás", keywords: "back historial" },
  { id: "adelante", label: "Adelante", keywords: "forward" },
  { id: "historial", label: "Historial", keywords: "history" },
  { id: "favoritos", label: "Favoritos", keywords: "bookmarks" },
  { id: "descargas", label: "Descargas", keywords: "downloads" },
  { id: "ajustes", label: "Ajustes", keywords: "settings" },
  { id: "modo-oscuro", label: "Forzar modo oscuro", keywords: "dark tema" },
  { id: "captura", label: "Capturar página", keywords: "screenshot captura" },
  { id: "pip", label: "Picture-in-picture", keywords: "pip video" },
  { id: "buscar", label: "Buscar en página", keywords: "find search" },
  { id: "summarize", label: "Resumir página", keywords: "summarize resumen leer lectura reader" },
];

function filtrarAcciones(query, acciones = ACCIONES) {
  const q = String(query || "").toLowerCase().trim();
  if (!q) return acciones.slice();
  const terminos = q.split(/\s+/).filter(Boolean);
  return acciones.filter((a) => {
    const texto = `${a.label} ${a.keywords} ${a.id}`.toLowerCase();
    return terminos.every((t) => texto.includes(t));
  });
}

module.exports = { ACCIONES, filtrarAcciones };
