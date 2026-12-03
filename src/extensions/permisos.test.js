"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { MAX_PERMISOS, PERMISOS_CONOCIDOS, describirPermiso, normalizarPermisos, riesgoMaximo } = require("./permisos");

test("reconoce permisos conocidos y expone etiqueta, descripción y riesgo", () => {
  const info = describirPermiso("cookies");
  assert.equal(info.id, "cookies");
  assert.equal(info.riesgo, "alto");
  assert.ok(info.etiqueta.length > 0);
  assert.ok(info.descripcion.length > 0);
  assert.equal(describirPermiso("no.existe"), null);
  assert.ok(PERMISOS_CONOCIDOS.includes("storage"));
});

test("acepta nombres con punto como system.cpu", () => {
  const resultado = normalizarPermisos(["system.cpu", "activeTab"]);
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.permisos, ["system.cpu", "activeTab"]);
  assert.equal(describirPermiso("system.cpu")?.riesgo, "alto");
});

test("normaliza duplicados y conserva el orden", () => {
  const resultado = normalizarPermisos(["storage", "tabs", "storage"]);
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.permisos, ["storage", "tabs"]);
});

test("rechaza permisos desconocidos con motivo", () => {
  const resultado = normalizarPermisos(["storage", "permiso.inventado"]);
  assert.equal(resultado.ok, false);
  assert.equal(resultado.errores[0].codigo, "permiso_no_soportado");
  assert.match(resultado.errores[0].mensaje, /permiso\.inventado/);
});

test("rechaza tipos que no son lista o strings", () => {
  assert.equal(normalizarPermisos("storage").ok, false);
  const resultado = normalizarPermisos(["storage", 7, ""]);
  assert.equal(resultado.ok, false);
  assert.ok(resultado.errores.some((e) => e.codigo === "permiso_invalido"));
});

test("acepta ausencia de permisos como lista vacía", () => {
  assert.deepEqual(normalizarPermisos(undefined), { ok: true, permisos: [], errores: [] });
  assert.deepEqual(normalizarPermisos(null), { ok: true, permisos: [], errores: [] });
});

test("impone el máximo de permisos", () => {
  const muchos = Array.from({ length: MAX_PERMISOS + 1 }, () => "storage");
  const resultado = normalizarPermisos(muchos);
  assert.equal(resultado.ok, false);
  assert.ok(resultado.errores.some((e) => e.codigo === "permisos_demasiados"));
});

test("calcula el riesgo máximo declarado", () => {
  assert.equal(riesgoMaximo(["storage", "notifications"]), "bajo");
  assert.equal(riesgoMaximo(["storage", "tabs"]), "medio");
  assert.equal(riesgoMaximo(["storage", "cookies"]), "alto");
  assert.equal(riesgoMaximo([]), null);
  assert.equal(riesgoMaximo(["desconocido"]), null);
});
