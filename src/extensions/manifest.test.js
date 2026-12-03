"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validarManifest, validarRutaRelativa } = require("./manifest");

function manifiesto(extra = {}) {
  return {
    manifest_version: 3,
    name: "Demo Barry",
    version: "1.2.3",
    description: "Extensión de prueba para páginas permitidas.",
    permissions: ["storage", "notifications"],
    content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"] }],
    ...extra,
  };
}

test("acepta un manifest mínimo y normaliza content scripts", () => {
  const resultado = validarManifest(manifiesto({ action: { default_title: "Demo" } }));
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.manifest.permissions, ["storage", "notifications"]);
  assert.deepEqual(resultado.manifest.contentScripts[0], {
    matches: ["https://example.com/*"],
    js: ["content.js"],
    css: [],
    runAt: "document_idle",
    allFrames: false,
    world: "ISOLATED",
  });
  assert.deepEqual(resultado.manifest.action, { defaultTitle: "Demo", defaultIcon: null });
});

test("rechaza falta de name, version o content_scripts con motivo", () => {
  assert.ok(validarManifest(manifiesto({ name: undefined })).errores.some((e) => e.codigo === "name_requerido"));
  assert.ok(validarManifest(manifiesto({ version: undefined })).errores.some((e) => e.codigo === "version_requerida"));
  assert.ok(validarManifest(manifiesto({ content_scripts: [] })).errores.some((e) => e.codigo === "content_scripts_requeridos"));
});

test("rechaza versiones inválidas y acepta 1 a 4 partes", () => {
  for (const version of ["", "uno", "1.2.3.4.5", "1..2", "v1.0.0", 3]) {
    assert.equal(validarManifest(manifiesto({ version })).ok, false, String(version));
  }
  for (const version of ["1", "1.0", "1.0.0", "1.0.0.0", "1.0.0-beta.1", "1.0.0+build.5"]) {
    assert.equal(validarManifest(manifiesto({ version })).ok, true, version);
  }
});

test("rechaza permisos desconocidos y normaliza duplicados", () => {
  assert.ok(validarManifest(manifiesto({ permissions: ["storage", "inventado"] })).errores.some((e) => e.codigo === "permiso_no_soportado"));
  assert.deepEqual(validarManifest(manifiesto({ permissions: ["storage", "storage", "tabs"] })).manifest.permissions, ["storage", "tabs"]);
});

test("rechaza run_at document_start, mundos MAIN, all_frames y about:blank", () => {
  const inicio = validarManifest(manifiesto({ content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"], run_at: "document_start" }] }));
  assert.ok(inicio.errores.some((e) => e.codigo === "run_at_no_soportado"));
  const main = validarManifest(manifiesto({ content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"], world: "MAIN" }] }));
  assert.ok(main.errores.some((e) => e.codigo === "world_no_soportado"));
  const frames = validarManifest(manifiesto({ content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"], all_frames: true }] }));
  assert.ok(frames.errores.some((e) => e.codigo === "all_frames_no_soportado"));
  const about = validarManifest(manifiesto({ content_scripts: [{ matches: ["https://example.com/*"], js: ["content.js"], match_about_blank: true }] }));
  assert.ok(about.errores.some((e) => e.codigo === "match_about_blank_no_soportado"));
});

test("rechaza rutas con traversal, absolutas o separador Windows", () => {
  for (const ruta of ["../evil.js", "/abs.js", "C:/x.js", "a\\b.js", "a//b.js", "./a.js"]) {
    assert.equal(validarManifest(manifiesto({ content_scripts: [{ matches: ["https://example.com/*"], js: [ruta] }] })).ok, false, ruta);
  }
});

test("rechaza match patterns inválidos y acepta css-only con <all_urls>", () => {
  assert.ok(validarManifest(manifiesto({ content_scripts: [{ matches: ["file:///*"], js: ["content.js"] }] })).errores.some((e) => e.codigo === "match_invalido"));
  const css = validarManifest(manifiesto({ content_scripts: [{ matches: ["<all_urls>"], css: ["styles.css"] }] }));
  assert.equal(css.ok, true);
  assert.deepEqual(css.manifest.contentScripts[0].js, []);
});

test("rechaza popups y campos que prometen capacidades no implementadas", () => {
  assert.ok(validarManifest(manifiesto({ action: { default_popup: "popup.html" } })).errores.some((e) => e.codigo === "action_popup_no_soportado"));
  for (const extra of [
    { background: { service_worker: "sw.js" } },
    { host_permissions: ["https://*/*"] },
    { options_page: "options.html" },
    { content_security_policy: { extension_pages: "script-src 'self'" } },
    { web_accessible_resources: ["logo.png"] },
  ]) {
    const resultado = validarManifest(manifiesto(extra));
    assert.equal(resultado.ok, false, JSON.stringify(extra));
    assert.ok(resultado.errores.some((e) => e.codigo === "campo_no_soportado"));
  }
});

test("rechaza action con default_icon por mapa o título no string", () => {
  assert.ok(validarManifest(manifiesto({ action: { default_icon: { 16: "icon.png" } } })).errores.some((e) => e.codigo === "action_icon_no_soportado"));
  assert.ok(validarManifest(manifiesto({ action: { default_title: 42 } })).errores.some((e) => e.codigo === "action_title_tipo"));
});

test("rechaza description larga y caracteres de control", () => {
  assert.ok(validarManifest(manifiesto({ description: "x".repeat(513) })).errores.some((e) => e.codigo === "description_larga"));
  assert.ok(validarManifest(manifiesto({ name: "Demo\u0001" })).errores.some((e) => e.codigo === "name_control"));
});

test("validarRutaRelativa acepta subcarpetas y extensión correcta", () => {
  assert.equal(validarRutaRelativa("scripts/content.js", "js", new Set([".js"])).ok, true);
  assert.equal(validarRutaRelativa("content.js", "js", new Set([".css"])).ok, false);
});
