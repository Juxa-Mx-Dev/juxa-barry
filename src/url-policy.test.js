"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { cargarPoliticaUrl, evaluarUrl, coincideHost } = require("./url-policy");

test("sin política permite http/https", () => {
  const p = cargarPoliticaUrl({});
  assert.equal(p.enterprise, false);
  assert.equal(evaluarUrl("https://example.com", p).permitido, true);
});

test("allowlist exige coincidencia y wildcard", () => {
  const p = cargarPoliticaUrl({ BARRY_URL_ALLOWLIST: "juxa.io,*.example.com" });
  assert.equal(p.enterprise, true);
  assert.equal(evaluarUrl("https://juxa.io/docs", p).permitido, true);
  assert.equal(evaluarUrl("https://app.example.com", p).permitido, true);
  assert.equal(evaluarUrl("https://example.com", p).permitido, true);
  assert.equal(evaluarUrl("https://otro.com", p).permitido, false);
});

test("blocklist gana sobre allowlist", () => {
  const p = cargarPoliticaUrl({ BARRY_URL_ALLOWLIST: "juxa.io", BARRY_URL_BLOCKLIST: "malware.juxa.io" });
  assert.equal(evaluarUrl("https://malware.juxa.io", p).permitido, false);
  assert.equal(evaluarUrl("https://juxa.io", p).permitido, true);
});

test("bloquea loopback, metadata y protocolos no http", () => {
  const p = cargarPoliticaUrl({});
  assert.equal(evaluarUrl("http://127.0.0.1", p).permitido, false);
  assert.equal(evaluarUrl("http://169.254.169.254/latest", p).permitido, false);
  assert.equal(evaluarUrl("file:///etc/passwd", p).permitido, false);
  assert.equal(evaluarUrl("javascript:alert(1)", p).permitido, false);
});

test("coincideHost respeta dominio y subdominio", () => {
  assert.equal(coincideHost("app.juxa.io", "juxa.io"), true);
  assert.equal(coincideHost("juxa.io", "juxa.io"), true);
  assert.equal(coincideHost("notjuxa.io", "juxa.io"), false);
  assert.equal(coincideHost("a.example.com", "*.example.com"), true);
});
