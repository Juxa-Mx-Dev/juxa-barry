"use strict";

/**
 * Workspaces core (puro): espacios con nombre que agrupan pestañas, con
 * activación determinista. Sin disco ni red; la persistencia/UI es aparte.
 */

const MAX_TABS = 200;

function normalizarWorkspace(entrada) {
  if (!entrada || typeof entrada !== "object") return null;
  const id = String(entrada.id || "").trim();
  const nombre = String(entrada.nombre || "").trim();
  if (!id || !nombre) return null;
  const tabs = Array.isArray(entrada.tabs)
    ? entrada.tabs.filter((u) => typeof u === "string" && /^https?:|^file:/i.test(u)).slice(0, MAX_TABS)
    : [];
  return { id, nombre, tabs, activo: Boolean(entrada.activo) };
}

function crearWorkspace(entrada) {
  return normalizarWorkspace(entrada);
}

function activarWorkspace(workspaces, id) {
  return (Array.isArray(workspaces) ? workspaces : []).map((w) => ({ ...w, activo: w.id === id }));
}

function workspaceActivo(workspaces) {
  return (Array.isArray(workspaces) ? workspaces : []).find((w) => w.activo) || null;
}

function agregarTabAWorkspace(ws, url) {
  if (!ws || typeof url !== "string" || !/^https?:|^file:/i.test(url)) return ws;
  if (ws.tabs.includes(url) || ws.tabs.length >= MAX_TABS) return ws;
  return { ...ws, tabs: [...ws.tabs, url] };
}

module.exports = { MAX_TABS, normalizarWorkspace, crearWorkspace, activarWorkspace, workspaceActivo, agregarTabAWorkspace };
