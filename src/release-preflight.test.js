"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluarPreflight } = require("../scripts/preflight-signing");

const CONFIG_OK = {
  protocols: [{ name: "Barry Deep Link", schemes: ["juxa"] }],
  mac: { notarize: true },
};

const ENV_MAC_OK = {
  CSC_LINK: "base64-falso-de-test",
  CSC_KEY_PASSWORD: "password-falso-de-test",
  APPLE_ID: "apple@example.invalid",
  APPLE_APP_SPECIFIC_PASSWORD: "app-password-falso",
  APPLE_TEAM_ID: "TEAMIDFAKE",
};

test("mac firmado sin variables falla con la lista exacta", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: {},
    entitlementsExists: true,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, false);
  assert.deepEqual(resultado.missing, [
    "CSC_LINK",
    "CSC_KEY_PASSWORD",
    "APPLE_ID",
    "APPLE_APP_SPECIFIC_PASSWORD",
    "APPLE_TEAM_ID",
  ]);
});

test("mac firmado distingue el grupo APPLE_API_KEY parcial", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: {
      ...ENV_MAC_OK,
      APPLE_ID: "",
      APPLE_APP_SPECIFIC_PASSWORD: "",
      APPLE_TEAM_ID: "",
      APPLE_API_KEY: "/ruta/AuthKey.p8",
    },
    entitlementsExists: true,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, false);
  assert.deepEqual(resultado.missing, ["APPLE_API_KEY_ID", "APPLE_API_ISSUER"]);
});

test("mac firmado acepta APPLE_API_KEY completo", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: {
      CSC_LINK: "base64-falso-de-test",
      CSC_KEY_PASSWORD: "password-falso-de-test",
      APPLE_API_KEY: "/ruta/AuthKey.p8",
      APPLE_API_KEY_ID: "KEYIDFAKE",
      APPLE_API_ISSUER: "issuer-falso",
    },
    entitlementsExists: true,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.missing, []);
});

test("mac firmado exige entitlements existentes", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: ENV_MAC_OK,
    entitlementsExists: false,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, false);
  assert.ok(resultado.errors.some((error) => error.includes("entitlements.mac.plist")));
});

test("mac firmado exige notarize activo y protocolo juxa", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: ENV_MAC_OK,
    entitlementsExists: true,
    config: {
      protocols: [{ name: "Barry", schemes: ["https"] }],
      mac: { notarize: false },
    },
  });
  assert.equal(resultado.ok, false);
  assert.equal(resultado.errors.length, 2);
});

test("unsigned es explícito y no exige certificados", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "unsigned",
    env: {},
    entitlementsExists: true,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.missing, []);
  assert.match(resultado.warnings[0], /UNSIGNED EXPLÍCITO/);
});

test("windows firmado exige CSC_* canónicos", () => {
  const resultado = evaluarPreflight({
    platform: "win",
    mode: "signed",
    env: {},
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, false);
  assert.deepEqual(resultado.missing, ["CSC_LINK", "CSC_KEY_PASSWORD"]);
});

test("windows firmado acepta los alias WIN_CSC_*", () => {
  const resultado = evaluarPreflight({
    platform: "win",
    mode: "signed",
    env: {
      WIN_CSC_LINK: "base64-falso-de-test",
      WIN_CSC_KEY_PASSWORD: "password-falso-de-test",
    },
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.missing, []);
});

test("CSC_NAME permite firma por identidad de keychain", () => {
  const resultado = evaluarPreflight({
    platform: "mac",
    mode: "signed",
    env: {
      CSC_NAME: "Developer ID Application: JX Labs (FAKE)",
      APPLE_ID: "apple@example.invalid",
      APPLE_APP_SPECIFIC_PASSWORD: "app-password-falso",
      APPLE_TEAM_ID: "TEAMIDFAKE",
    },
    entitlementsExists: true,
    config: CONFIG_OK,
  });
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.missing, []);
});
