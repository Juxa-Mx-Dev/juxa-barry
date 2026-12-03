"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validarManifest, versionValida, normalizarVersion } = require("./extension-manifest");

function base(extra = {}) {
  return {
    manifest_version: 3,
    name: "Demo",
    version: "1.0.0",
    description: "Una extensión de prueba.",
    permissions: ["storage"],
    host_permissions: ["https://example.com/*"],
    ...extra,
  };
}

test("acepta un manifest MV3 mínimo y devuelve permisos declarados", () => {
  const resultado = validarManifest(base());
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.errors, []);
  assert.equal(resultado.manifest.name, "Demo");
  assert.equal(resultado.manifest.version, "1.0.0");
  assert.equal(resultado.manifest.manifestVersion, 3);
  assert.deepEqual(resultado.manifest.permissions, ["storage"]);
  assert.deepEqual(resultado.manifest.hostPermissions, ["https://example.com/*"]);
});

test("separa hosts declarados en permissions (MV2) de permisos de API", () => {
  const resultado = validarManifest(
    base({
      manifest_version: 2,
      permissions: ["storage", "https://*.example.com/*", "<all_urls>"],
      host_permissions: ["http://localhost/*"],
    }),
  );
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.manifest.permissions, ["storage"]);
  assert.deepEqual(resultado.manifest.hostPermissions, [
    "https://*.example.com/*",
    "<all_urls>",
    "http://localhost/*",
  ]);
  assert.ok(resultado.warnings.includes("manifest_v2_en_desuso"));
  assert.ok(resultado.warnings.includes("acceso_a_todos_los_sitios"));
});

test("rechaza manifest inválido sin lanzar", () => {
  const casos = [
    [null, "manifest_no_es_objeto"],
    [{}, "manifest_version_invalida"],
    [base({ manifest_version: 1 }), "manifest_version_invalida"],
    [base({ name: "" }), "name_requerido"],
    [base({ version: "1.0.0-beta" }), "version_invalida"],
    [base({ version: "1.0.0.0.0" }), "version_invalida"],
    [base({ permissions: "storage" }), "permissions_no_es_lista"],
    [base({ host_permissions: ["ftp://example.com/*"] }), "host_permissions_patron_invalido"],
    [base({ permissions: ["not a permission!"] }), "permiso_invalido"],
  ];
  for (const [entrada, codigo] of casos) {
    const resultado = validarManifest(entrada);
    assert.equal(resultado.ok, false, codigo);
    assert.ok(resultado.errors.includes(codigo), `${codigo}: ${resultado.errors.join(",")}`);
  }
});

test("rechaza código remoto en content_scripts y background", () => {
  const remoto = validarManifest(
    base({
      content_scripts: [{ matches: ["https://example.com/*"], js: ["https://cdn.example/x.js"] }],
    }),
  );
  assert.equal(remoto.ok, false);
  assert.ok(remoto.errors.some((error) => error.endsWith("ruta_remota")));

  const worker = validarManifest(
    base({ background: { service_worker: "https://cdn.example/worker.js" } }),
  );
  assert.equal(worker.ok, false);
  assert.ok(worker.errors.includes("service_worker_ruta_remota"));
});

test("marca permisos sensibles y CSP peligrosa como advertencias", () => {
  const resultado = validarManifest(
    base({
      permissions: ["debugger", "nativeMessaging"],
      content_security_policy: "script-src 'self' 'unsafe-eval'",
    }),
  );
  assert.equal(resultado.ok, true);
  assert.ok(resultado.warnings.includes("permiso_sensible:debugger"));
  assert.ok(resultado.warnings.includes("permiso_sensible:nativeMessaging"));
  assert.ok(resultado.warnings.includes("csp_unsafe_eval"));
});

test("rechaza CSP con origen remoto de scripts", () => {
  const resultado = validarManifest(
    base({ content_security_policy: "script-src 'self' https://cdn.example" }),
  );
  assert.equal(resultado.ok, false);
  assert.ok(resultado.errors.includes("csp_fuente_remota"));
});

test("deduplica permisos y valida versiones", () => {
  const resultado = validarManifest(
    base({ permissions: ["storage", "storage", "tabs"] }),
  );
  assert.deepEqual(resultado.manifest.permissions, ["storage", "tabs"]);

  assert.equal(versionValida("0.0.0.1"), true);
  assert.equal(versionValida("65535.0"), true);
  assert.equal(versionValida("65536.0"), false);
  assert.equal(versionValida("01.2"), false);
  assert.equal(normalizarVersion(" 2.1.0 "), "2.1.0");
  assert.equal(normalizarVersion(""), null);
});
