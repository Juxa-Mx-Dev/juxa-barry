"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseArgs,
  construirConfig,
  preparar,
} = require("../scripts/release-build");

test("sin BARRY_UPDATE_FEED no hay provider de publicación", () => {
  const resultado = preparar({ platform: "mac", unsigned: true, env: {} });
  assert.equal(resultado.feed, null);
  assert.equal("publish" in resultado.config, false);
  assert.match(resultado.warnings.join(" "), /BARRY_UPDATE_FEED no está definido/);
  assert.match(resultado.warnings.join(" "), /UNSIGNED EXPLÍCITO/);
});

test("un feed https propio se traduce a provider generic", () => {
  const resultado = preparar({
    platform: "mac",
    env: { BARRY_UPDATE_FEED: "https://updates.example.invalid/barry/" },
  });
  assert.equal(resultado.feed, "https://updates.example.invalid/barry");
  assert.deepEqual(resultado.config.publish, [
    { provider: "generic", url: "https://updates.example.invalid/barry" },
  ]);
});

test("un feed inseguro o con credenciales falla", () => {
  assert.throws(
    () => preparar({ platform: "mac", env: { BARRY_UPDATE_FEED: "http://updates.example.invalid" } }),
    /BARRY_UPDATE_FEED inválido/,
  );
  assert.throws(
    () =>
      preparar({
        platform: "mac",
        env: { BARRY_UPDATE_FEED: "https://user:pass@updates.example.invalid" },
      }),
    /BARRY_UPDATE_FEED inválido/,
  );
});

test("unsigned desactiva notarización en macOS y firma en Windows", () => {
  assert.deepEqual(construirConfig({ platform: "mac", unsigned: true, feed: null }), {
    mac: { notarize: false },
  });
  assert.deepEqual(construirConfig({ platform: "win", unsigned: true, feed: null }), {
    win: { signExecutable: false },
  });
});

test("signed no desactiva firma y conserva publish si hay feed", () => {
  assert.deepEqual(
    construirConfig({
      platform: "mac",
      unsigned: false,
      feed: "https://updates.example.invalid/barry",
    }),
    {
      publish: [{ provider: "generic", url: "https://updates.example.invalid/barry" }],
    },
  );
});

test("parseArgs exige plataforma y modos excluyentes", () => {
  assert.deepEqual(parseArgs(["--mac", "--unsigned"]), {
    help: false,
    platform: "mac",
    unsigned: true,
  });
  assert.deepEqual(parseArgs(["--win"]), {
    help: false,
    platform: "win",
    unsigned: false,
  });
  assert.throws(() => parseArgs([]), /Falta --mac o --win/);
  assert.throws(() => parseArgs(["--mac", "--signed", "--unsigned"]), /mutuamente excluyentes/);
  assert.throws(() => parseArgs(["--mac", "--otra"]), /Argumento desconocido/);
});
