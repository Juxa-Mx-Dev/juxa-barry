"use strict";

/**
 * Validación y normalización del manifest.json de una extensión local.
 * No ejecuta nada: devuelve una forma canónica o rechazos con motivo.
 *
 * Solo se admite lo que el runtime puede cumplir: content scripts aislados
 * sobre HTTP(S). Background, service workers, popups, APIs privilegiadas,
 * document_start, all_frames y campos equivalentes se rechazan en vez de
 * ignorarse en silencio.
 */

const path = require("node:path");
const { normalizarPermisos, describirPermiso } = require("./permisos");
const { normalizarPatron } = require("./match");

const MAX = Object.freeze({
  manifestBytes: 64 * 1024,
  name: 64,
  description: 512,
  version: 32,
  contentScripts: 20,
  matchesPorScript: 30,
  jsPorScript: 20,
  cssPorScript: 10,
  ruta: 200,
  actionTitle: 64,
});

const PATRON_VERSION = /^\d{1,9}(?:\.\d{1,9}){0,3}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const EXTENSIONES_JS = new Set([".js", ".mjs"]);
const EXTENSIONES_CSS = new Set([".css"]);
const EXTENSIONES_ICONO = new Set([".png", ".jpg", ".jpeg", ".svg", ".webp"]);

function error(campo, codigo, mensaje) {
  return { campo, codigo, mensaje };
}

function validarRutaRelativa(valor, campo, extensionesPermitidas) {
  if (typeof valor !== "string") return { ok: false, error: error(campo, "ruta_tipo", `${campo} debe ser un string.`) };
  const ruta = valor.trim();
  if (!ruta) return { ok: false, error: error(campo, "ruta_vacia", `${campo} no puede estar vacío.`) };
  if (ruta.length > MAX.ruta) return { ok: false, error: error(campo, "ruta_larga", `${campo} supera ${MAX.ruta} caracteres.`) };
  if (/[\u0000-\u001f\u007f]/.test(ruta) || ruta.includes("\0")) {
    return { ok: false, error: error(campo, "ruta_control", `${campo} contiene caracteres de control.`) };
  }
  if (ruta.includes("\\")) return { ok: false, error: error(campo, "ruta_separador", `${campo} debe usar / como separador.`) };
  if (ruta.includes("://") || ruta.startsWith("/") || ruta.startsWith("//") || /^[a-zA-Z]:/.test(ruta)) {
    return { ok: false, error: error(campo, "ruta_absoluta", `${campo} debe ser una ruta relativa dentro de la extensión.`) };
  }
  const segmentos = ruta.split("/");
  if (segmentos.some((segmento) => !segmento || segmento === "." || segmento === "..")) {
    return { ok: false, error: error(campo, "ruta_traversal", `${campo} no puede contener segmentos vacíos, . ni ...`) };
  }
  const extension = path.extname(ruta).toLowerCase();
  if (extensionesPermitidas && !extensionesPermitidas.has(extension)) {
    return {
      ok: false,
      error: error(campo, "ruta_extension", `${campo} debe terminar en ${[...extensionesPermitidas].join(" o ")}.`),
    };
  }
  return { ok: true, ruta };
}

function validarListaCadenas(valor, campo, { maximo, extensiones }) {
  const errores = [];
  if (!Array.isArray(valor)) {
    return { ok: false, lista: [], errores: [error(campo, "lista_tipo", `${campo} debe ser una lista.`)] };
  }
  if (valor.length > maximo) errores.push(error(campo, "lista_larga", `${campo} admite como máximo ${maximo} entradas.`));
  const lista = [];
  const vistos = new Set();
  for (const item of valor) {
    const resultado = validarRutaRelativa(item, campo, extensiones);
    if (!resultado.ok) {
      errores.push(resultado.error);
      continue;
    }
    if (!vistos.has(resultado.ruta)) {
      vistos.add(resultado.ruta);
      lista.push(resultado.ruta);
    }
  }
  return { ok: errores.length === 0, lista, errores };
}

function validarMatches(valor) {
  const errores = [];
  if (!Array.isArray(valor) || valor.length === 0) {
    return {
      ok: false,
      matches: [],
      errores: [error("content_scripts.matches", "matches_requeridos", "Cada content script requiere al menos un match pattern.")],
    };
  }
  if (valor.length > MAX.matchesPorScript) {
    errores.push(error("content_scripts.matches", "matches_demasiados", `matches admite como máximo ${MAX.matchesPorScript} patrones.`));
  }
  const matches = [];
  const vistos = new Set();
  for (const item of valor) {
    const normalizado = normalizarPatron(item);
    if (!normalizado) {
      errores.push(
        error(
          "content_scripts.matches",
          "match_invalido",
          `Match pattern inválido: ${String(item)}. Usa *://host/path, https://host/path o <all_urls>.`,
        ),
      );
      continue;
    }
    if (!vistos.has(normalizado)) {
      vistos.add(normalizado);
      matches.push(normalizado);
    }
  }
  return { ok: errores.length === 0, matches, errores };
}

function validarContentScript(entrada, indice) {
  const campo = `content_scripts[${indice}]`;
  const errores = [];
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
    return { ok: false, script: null, errores: [error(campo, "content_script_tipo", "Cada content script debe ser un objeto.")] };
  }
  const matches = validarMatches(entrada.matches);
  errores.push(...matches.errores);
  const js = entrada.js === undefined
    ? { ok: true, lista: [], errores: [] }
    : validarListaCadenas(entrada.js, `${campo}.js`, { maximo: MAX.jsPorScript, extensiones: EXTENSIONES_JS });
  errores.push(...js.errores);
  const css = entrada.css === undefined
    ? { ok: true, lista: [], errores: [] }
    : validarListaCadenas(entrada.css, `${campo}.css`, { maximo: MAX.cssPorScript, extensiones: EXTENSIONES_CSS });
  errores.push(...css.errores);
  if (js.lista.length === 0 && css.lista.length === 0) {
    errores.push(error(campo, "content_script_vacio", "El content script no declara archivos js ni css."));
  }

  let runAt = "document_idle";
  if (entrada.run_at !== undefined) {
    const valor = String(entrada.run_at || "").trim().toLowerCase();
    if (valor === "document_start") {
      errores.push(
        error(
          `${campo}.run_at`,
          "run_at_no_soportado",
          "document_start no está soportado: el runtime inyecta después de dom-ready y no usa preloads por extensión.",
        ),
      );
    } else if (valor === "document_end" || valor === "document_idle") {
      runAt = valor;
    } else {
      errores.push(error(`${campo}.run_at`, "run_at_invalido", "run_at solo admite document_end o document_idle."));
    }
  }

  if (entrada.all_frames !== undefined) {
    if (typeof entrada.all_frames !== "boolean") {
      errores.push(error(`${campo}.all_frames`, "all_frames_tipo", "all_frames debe ser booleano."));
    } else if (entrada.all_frames === true) {
      errores.push(error(`${campo}.all_frames`, "all_frames_no_soportado", "all_frames no está soportado: solo frame principal."));
    }
  }

  if (entrada.match_about_blank !== undefined) {
    if (typeof entrada.match_about_blank !== "boolean") {
      errores.push(error(`${campo}.match_about_blank`, "match_about_blank_tipo", "match_about_blank debe ser booleano."));
    } else if (entrada.match_about_blank === true) {
      errores.push(error(`${campo}.match_about_blank`, "match_about_blank_no_soportado", "Barry no inyecta en páginas about:."));
    }
  }

  if (entrada.world !== undefined) {
    const mundo = String(entrada.world || "").trim().toUpperCase();
    if (mundo !== "ISOLATED") {
      errores.push(error(`${campo}.world`, "world_no_soportado", "Solo se admite world=ISOLATED; MAIN no está permitido."));
    }
  }

  for (const clave of ["exclude_matches", "include_globs", "exclude_globs"]) {
    if (entrada[clave] === undefined) continue;
    if (!Array.isArray(entrada[clave]) || entrada[clave].length > 0) {
      errores.push(error(`${campo}.${clave}`, "filtro_no_soportado", `${clave} no está soportado en este runtime.`));
    }
  }

  return {
    ok: errores.length === 0,
    script: { matches: matches.matches, js: js.lista, css: css.lista, runAt, allFrames: false, world: "ISOLATED" },
    errores,
  };
}

function validarAction(entrada) {
  if (entrada === undefined || entrada === null) return { ok: true, action: null, errores: [] };
  const errores = [];
  if (typeof entrada !== "object" || Array.isArray(entrada)) {
    return { ok: false, action: null, errores: [error("action", "action_tipo", "action debe ser un objeto.")] };
  }
  if (entrada.default_popup !== undefined && String(entrada.default_popup || "").trim() !== "") {
    errores.push(
      error(
        "action.default_popup",
        "action_popup_no_soportado",
        "Los popups de acción no están soportados: no se abren páginas de extensión con privilegios.",
      ),
    );
  }
  let defaultTitle = null;
  if (entrada.default_title !== undefined) {
    if (typeof entrada.default_title !== "string") {
      errores.push(error("action.default_title", "action_title_tipo", "default_title debe ser un string."));
    } else {
      const titulo = entrada.default_title.trim();
      if (titulo.length > MAX.actionTitle) {
        errores.push(error("action.default_title", "action_title_largo", `default_title supera ${MAX.actionTitle} caracteres.`));
      } else if (/[\u0000-\u001f\u007f]/.test(titulo)) {
        errores.push(error("action.default_title", "action_title_control", "default_title contiene caracteres de control."));
      } else {
        defaultTitle = titulo || null;
      }
    }
  }
  let defaultIcon = null;
  if (entrada.default_icon !== undefined) {
    if (typeof entrada.default_icon !== "string") {
      errores.push(
        error(
          "action.default_icon",
          "action_icon_no_soportado",
          "default_icon debe ser una ruta string; los mapas por tamaño no están soportados.",
        ),
      );
    } else {
      const resultado = validarRutaRelativa(entrada.default_icon, "action.default_icon", EXTENSIONES_ICONO);
      if (!resultado.ok) errores.push(resultado.error);
      else defaultIcon = resultado.ruta;
    }
  }
  return { ok: errores.length === 0, action: { defaultTitle, defaultIcon }, errores };
}

const CAMPOS_NO_SOPORTADOS = [
  "background",
  "options_page",
  "options_ui",
  "devtools_page",
  "side_panel",
  "chrome_url_overrides",
  "omnibox",
  "commands",
  "web_accessible_resources",
  "externally_connectable",
  "content_security_policy",
  "host_permissions",
  "optional_permissions",
  "optional_host_permissions",
  "storage.managed_schema",
];

function validarManifest(crudo) {
  const errores = [];
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) {
    return { ok: false, manifest: null, errores: [error("manifest", "manifest_tipo", "manifest.json debe contener un objeto JSON.")] };
  }

  for (const campo of CAMPOS_NO_SOPORTADOS) {
    if (crudo[campo] === undefined) continue;
    const valor = crudo[campo];
    const vacio =
      valor === null ||
      valor === "" ||
      (Array.isArray(valor) && valor.length === 0) ||
      (typeof valor === "object" && !Array.isArray(valor) && Object.keys(valor).length === 0);
    if (!vacio) {
      errores.push(error(campo, "campo_no_soportado", `${campo} no está soportado: solo se ejecutan content scripts aislados.`));
    }
  }

  let manifestVersion = 3;
  if (crudo.manifest_version !== undefined) {
    manifestVersion = Number(crudo.manifest_version);
    if (manifestVersion !== 2 && manifestVersion !== 3) {
      errores.push(error("manifest_version", "manifest_version_invalida", "manifest_version debe ser 2 o 3."));
    }
  }

  let name = "";
  if (typeof crudo.name !== "string") {
    errores.push(error("name", "name_requerido", "name es obligatorio y debe ser un string."));
  } else {
    name = crudo.name.trim();
    if (!name) errores.push(error("name", "name_vacio", "name no puede estar vacío."));
    else if (name.length > MAX.name) errores.push(error("name", "name_largo", `name supera ${MAX.name} caracteres.`));
    else if (/[\u0000-\u001f\u007f]/.test(name)) errores.push(error("name", "name_control", "name contiene caracteres de control."));
  }

  let version = "";
  if (typeof crudo.version !== "string") {
    errores.push(error("version", "version_requerida", "version es obligatoria y debe ser un string."));
  } else {
    version = crudo.version.trim();
    if (!PATRON_VERSION.test(version) || version.length > MAX.version) {
      errores.push(error("version", "version_invalida", "version debe ser numérica con 1 a 4 partes, por ejemplo 1.0.0."));
    }
  }

  let description = "";
  if (crudo.description !== undefined && crudo.description !== null) {
    if (typeof crudo.description !== "string") {
      errores.push(error("description", "description_tipo", "description debe ser un string."));
    } else {
      description = crudo.description.trim();
      if (description.length > MAX.description) {
        errores.push(error("description", "description_larga", `description supera ${MAX.description} caracteres.`));
      } else if (/[\u0000-\u001f\u007f]/.test(description)) {
        errores.push(error("description", "description_control", "description contiene caracteres de control."));
      }
    }
  }

  const permisos = normalizarPermisos(crudo.permissions);
  errores.push(...permisos.errores);

  const contentScripts = [];
  if (!Array.isArray(crudo.content_scripts) || crudo.content_scripts.length === 0) {
    errores.push(
      error("content_scripts", "content_scripts_requeridos", "content_scripts es obligatorio: solo se ejecutan content scripts."),
    );
  } else {
    if (crudo.content_scripts.length > MAX.contentScripts) {
      errores.push(
        error("content_scripts", "content_scripts_demasiados", `content_scripts admite como máximo ${MAX.contentScripts} entradas.`),
      );
    }
    crudo.content_scripts.slice(0, MAX.contentScripts).forEach((entrada, indice) => {
      const resultado = validarContentScript(entrada, indice);
      errores.push(...resultado.errores);
      if (resultado.script) contentScripts.push(resultado.script);
    });
  }

  const action = validarAction(crudo.action);
  errores.push(...action.errores);

  if (errores.length > 0) return { ok: false, manifest: null, errores };

  return {
    ok: true,
    manifest: {
      manifestVersion,
      name,
      version,
      description,
      permissions: permisos.permisos,
      contentScripts,
      action: action.action,
    },
    errores: [],
  };
}

function permisosDetallados(permisos) {
  return (Array.isArray(permisos) ? permisos : []).map((id) => describirPermiso(id)).filter(Boolean);
}

function formatearErrores(errores) {
  return (Array.isArray(errores) ? errores : []).map((item) => item?.mensaje || item?.codigo || "manifest inválido").join(" ");
}

module.exports = {
  MAX,
  PATRON_VERSION,
  validarManifest,
  validarRutaRelativa,
  permisosDetallados,
  formatearErrores,
};
