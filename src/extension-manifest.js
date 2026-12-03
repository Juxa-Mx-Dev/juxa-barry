"use strict";

/**
 * Validación pura de `manifest.json` para extensiones locales de Barry.
 *
 * Barry carga extensiones con `session.loadExtension` (runtime Chromium), no
 * con una tienda propia. Este módulo valida lo mínimo para no instalar algo
 * roto ni algo que declare código remoto, y devuelve los permisos declarados
 * para mostrarlos con honestidad en Ajustes. No ejecuta el manifest.
 */

const { normalizarPatron, TODO_URL } = require("./extensions/match");

const MAX_NAME = 75;
const MAX_VERSION_PARTS = 4;
const MAX_VERSION_PART = 65535;
const MAX_DESCRIPTION = 132;
const MAX_PERMISSIONS = 64;
const MAX_PERMISSION_LENGTH = 128;
const MAX_MANIFEST_BYTES = 1024 * 1024;

const VERSION_RE = /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){0,3}$/;
const PERMISO_RE = /^[a-z][a-z0-9_]{0,63}$/i;

const PERMISOS_SENSIBLES = new Set([
  "debugger",
  "nativeMessaging",
  "proxy",
  "management",
  "clipboardRead",
  "history",
  "cookies",
  "webRequest",
  "webRequestBlocking",
  "downloads",
  "identity",
  "privacy",
  "system.cpu",
  "system.memory",
  "system.storage",
]);

function recortar(texto, max) {
  const limpio = String(texto ?? "").trim();
  return limpio.length <= max ? limpio : limpio.slice(0, max);
}

/** Una versión de extensión: 1 a 4 enteros separados por punto, 0–65535. */
function versionValida(valor) {
  if (typeof valor !== "string" || !VERSION_RE.test(valor.trim())) return false;
  return valor
    .trim()
    .split(".")
    .every((parte) => Number(parte) <= MAX_VERSION_PART);
}

function normalizarVersion(valor) {
  return versionValida(valor) ? String(valor).trim() : null;
}

function esPatronHost(valor) {
  return /^(\*|https?):\/\//i.test(valor) || String(valor).toLowerCase() === TODO_URL;
}

function normalizarLista(valor, { nombre, errors, warnings }) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) {
    errors.push(`${nombre}_no_es_lista`);
    return [];
  }
  const salida = [];
  const vistos = new Set();
  for (const item of valor) {
    if (typeof item !== "string") {
      errors.push(`${nombre}_entrada_invalida`);
      continue;
    }
    const limpio = recortar(item, MAX_PERMISSION_LENGTH);
    if (!limpio) {
      errors.push(`${nombre}_entrada_vacia`);
      continue;
    }
    if (!vistos.has(limpio)) {
      vistos.add(limpio);
      salida.push(limpio);
    }
    if (salida.length > MAX_PERMISSIONS) {
      errors.push(`${nombre}_demasiados`);
      break;
    }
  }
  return salida;
}

function clasificarPermisos(permisos, { errors, warnings }) {
  const api = [];
  const hosts = [];
  for (const permiso of permisos) {
    if (esPatronHost(permiso)) {
      const patron = normalizarPatron(permiso);
      if (!patron) {
        errors.push("patron_host_invalido");
        continue;
      }
      if (!hosts.includes(patron)) hosts.push(patron);
      continue;
    }
    if (!PERMISO_RE.test(permiso)) {
      errors.push("permiso_invalido");
      continue;
    }
    api.push(permiso);
    if (PERMISOS_SENSIBLES.has(permiso)) {
      warnings.push(`permiso_sensible:${permiso}`);
    }
  }
  return { api, hosts };
}

function validarHosts(valor, { nombre, errors, warnings }) {
  const lista = normalizarLista(valor, { nombre, errors, warnings });
  const hosts = [];
  for (const item of lista) {
    const patron = normalizarPatron(item);
    if (!patron) {
      errors.push(`${nombre}_patron_invalido`);
      continue;
    }
    if (!hosts.includes(patron)) hosts.push(patron);
  }
  return hosts;
}

function rutasLocales(valor, { nombre, errors }) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) {
    errors.push(`${nombre}_no_es_lista`);
    return [];
  }
  const salida = [];
  for (const item of valor) {
    if (typeof item !== "string" || !item.trim()) {
      errors.push(`${nombre}_entrada_invalida`);
      continue;
    }
    const ruta = item.trim();
    // Sin esquema ni ruta absoluta: el código de la extensión es local.
    if (/^[a-z][a-z0-9+.-]*:/i.test(ruta) || ruta.startsWith("/") || ruta.includes("..")) {
      errors.push(`${nombre}_ruta_remota`);
      continue;
    }
    salida.push(ruta);
  }
  return salida;
}

function validarContentScripts(valor, { errors }) {
  if (valor === undefined || valor === null) return;
  if (!Array.isArray(valor)) {
    errors.push("content_scripts_no_es_lista");
    return;
  }
  valor.forEach((script, indice) => {
    if (!script || typeof script !== "object") {
      errors.push(`content_scripts_${indice}_invalido`);
      return;
    }
    const matches = normalizarLista(script.matches, {
      nombre: `content_scripts_${indice}_matches`,
      errors,
      warnings: [],
    });
    if (matches.length === 0) errors.push(`content_scripts_${indice}_sin_matches`);
    for (const patron of matches) {
      if (!normalizarPatron(patron)) {
        errors.push(`content_scripts_${indice}_patron_invalido`);
      }
    }
    rutasLocales(script.js, { nombre: `content_scripts_${indice}_js`, errors });
    rutasLocales(script.css, { nombre: `content_scripts_${indice}_css`, errors });
  });
}

function validarBackground(valor, { errors }) {
  if (valor === undefined || valor === null) return;
  if (typeof valor !== "object") {
    errors.push("background_invalido");
    return;
  }
  // MV3: service_worker; MV2: scripts. Ambos deben ser archivos locales.
  if (valor.service_worker !== undefined) {
    if (typeof valor.service_worker !== "string" || !valor.service_worker.trim()) {
      errors.push("service_worker_invalido");
    } else {
      rutasLocales([valor.service_worker], { nombre: "service_worker", errors });
    }
  }
  rutasLocales(valor.scripts, { nombre: "background_scripts", errors });
}

function validarCsp(valor, { errors, warnings }) {
  if (valor === undefined || valor === null) return;
  const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
  if (/unsafe-eval/i.test(texto)) warnings.push("csp_unsafe_eval");
  if (/(?:script-src|default-src)[^;]*(?:https?:|\*)/i.test(texto)) {
    errors.push("csp_fuente_remota");
  }
}

/**
 * @param {unknown} crudo
 * @returns {{ok: boolean, errors: string[], warnings: string[], manifest: object|null}}
 */
function validarManifest(crudo) {
  const errors = [];
  const warnings = [];
  const datos = crudo && typeof crudo === "object" && !Array.isArray(crudo) ? crudo : null;
  if (!datos) {
    return { ok: false, errors: ["manifest_no_es_objeto"], warnings, manifest: null };
  }

  const manifestVersion = Number(datos.manifest_version);
  if (manifestVersion !== 2 && manifestVersion !== 3) {
    errors.push("manifest_version_invalida");
  } else if (manifestVersion === 2) {
    warnings.push("manifest_v2_en_desuso");
  }

  const name = typeof datos.name === "string" ? recortar(datos.name, MAX_NAME) : "";
  if (!name) errors.push("name_requerido");
  if (typeof datos.name === "string" && datos.name.length > MAX_NAME) {
    warnings.push("name_recortado");
  }

  const version = normalizarVersion(datos.version);
  if (!version) errors.push("version_invalida");

  let description = "";
  if (datos.description !== undefined && datos.description !== null) {
    if (typeof datos.description !== "string") errors.push("description_invalida");
    else {
      description = recortar(datos.description, MAX_DESCRIPTION);
      if (datos.description.length > MAX_DESCRIPTION) warnings.push("description_recortada");
    }
  } else {
    warnings.push("sin_description");
  }

  const permisosDeclarados = normalizarLista(datos.permissions, {
    nombre: "permissions",
    errors,
    warnings,
  });
  const clasificados = clasificarPermisos(permisosDeclarados, { errors, warnings });
  const hostPermissions = validarHosts(datos.host_permissions, {
    nombre: "host_permissions",
    errors,
    warnings,
  });
  const optionalDeclarados = normalizarLista(datos.optional_permissions, {
    nombre: "optional_permissions",
    errors,
    warnings,
  });
  const optionalClasificados = clasificarPermisos(optionalDeclarados, { errors, warnings });
  const optionalHostPermissions = validarHosts(datos.optional_host_permissions, {
    nombre: "optional_host_permissions",
    errors,
    warnings,
  });

  const hosts = [];
  for (const host of [
    ...clasificados.hosts,
    ...hostPermissions,
    ...optionalClasificados.hosts,
    ...optionalHostPermissions,
  ]) {
    if (!hosts.includes(host)) hosts.push(host);
  }
  if (hosts.includes(TODO_URL) || hosts.includes("*://*/*")) {
    warnings.push("acceso_a_todos_los_sitios");
  }

  validarContentScripts(datos.content_scripts, { errors });
  validarBackground(datos.background, { errors });
  validarCsp(datos.content_security_policy, { errors, warnings });

  if (datos.key !== undefined && typeof datos.key !== "string") {
    warnings.push("key_ignorada");
  }

  const manifest = {
    manifestVersion: manifestVersion === 2 ? 2 : 3,
    name,
    version,
    description,
    permissions: clasificados.api,
    optionalPermissions: optionalClasificados.api,
    hostPermissions: hosts,
    hasKey: typeof datos.key === "string" && datos.key.trim().length > 0,
  };

  if (errors.length > 0) {
    return { ok: false, errors: [...new Set(errors)], warnings: [...new Set(warnings)], manifest: null };
  }
  return { ok: true, errors: [], warnings: [...new Set(warnings)], manifest };
}

module.exports = {
  MAX_MANIFEST_BYTES,
  PERMISOS_SENSIBLES,
  versionValida,
  normalizarVersion,
  validarManifest,
};
