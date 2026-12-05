"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { medidasAntiFingerprint, cabecerasFiltradas } = require("./anti-fingerprint");

test("medidas: nivel básico vs estricto", () => {
  const basico = medidasAntiFingerprint({ nivel: "basico" });
  assert.ok(basico.includes("userAgent"));
  assert.ok(basico.includes("headers"));
  assert.ok(!basico.includes("canvas"));

  const estricto = medidasAntiFingerprint({ nivel: "estricto" });
  assert.ok(estricto.includes("canvas"));
  assert.ok(estricto.includes("webgl"));
  assert.ok(estricto.includes("audio"));
  assert.ok(estricto.includes("fonts"));
});

test("cabecerasFiltradas quita las que delatan navegador", () => {
  const filtradas = cabecerasFiltradas({
    "user-agent": "Mozilla/5.0",
    "sec-ch-ua": '"Chromium";v="128"',
    "sec-ch-ua-platform": '"macOS"',
    "accept-language": "es-MX,es",
  });
  assert.equal(filtradas["user-agent"], "Mozilla/5.0");
  assert.equal(filtradas["sec-ch-ua"], undefined);
  assert.equal(filtradas["sec-ch-ua-platform"], undefined);
  assert.equal(filtradas["accept-language"], "es-MX,es");
});
