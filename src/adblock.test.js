"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluarSubrecurso, hostBloqueado, hostDeUrl, tamano } = require("./adblock");

test("hostDeUrl solo extrae hosts http/https", () => {
  assert.equal(hostDeUrl("https://ad.doubleclick.net/pixel"), "ad.doubleclick.net");
  assert.equal(hostDeUrl("http://example.com/x"), "example.com");
  assert.equal(hostDeUrl("file:///tmp/x.html"), null);
  assert.equal(hostDeUrl("chrome://settings"), null);
  assert.equal(hostDeUrl("no-es-url"), null);
});

test("bloquea host exacto y subdominios de redes conocidas", () => {
  assert.equal(hostBloqueado("doubleclick.net"), true);
  assert.equal(hostBloqueado("ad.doubleclick.net"), true);
  assert.equal(hostBloqueado("a.b.googlesyndication.com"), true);
  assert.equal(hostBloqueado("connect.facebook.net"), true);
});

test("no bloquea dominios normales ni falsos positivos", () => {
  assert.equal(hostBloqueado("example.com"), false);
  assert.equal(hostBloqueado("juxa.io"), false);
  // "notdoubleclick.net" no debe coincidir por sufijo.
  assert.equal(hostBloqueado("notdoubleclick.net"), false);
  assert.equal(hostBloqueado("doubleclick.net.evil.com"), false);
});

test("evaluarSubrecurso decide y reporta motivo", () => {
  assert.deepEqual(evaluarSubrecurso("https://cdn.taboola.com/libtrc/x.js"), {
    bloqueado: true,
    host: "cdn.taboola.com",
    motivo: "ad_tracker",
  });
  assert.deepEqual(evaluarSubrecurso("https://juxa.io/app.js"), {
    bloqueado: false,
    host: "juxa.io",
    motivo: null,
  });
});

test("la lista curada no está vacía y es acotada", () => {
  assert.ok(tamano() > 20);
  assert.ok(tamano() < 200);
});
