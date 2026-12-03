"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  sha1Hex,
  prefijoSHA1,
  sufijoSHA1,
  parsearRango,
  consultarHIBP,
} = require("./hibp");

test("SHA-1 conocido y prefijo de 5 caracteres", () => {
  assert.equal(sha1Hex("password"), "5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8");
  assert.equal(prefijoSHA1("password"), "5BAA6");
  assert.equal(sufijoSHA1("password"), "1E4C9B93F3F0682250B6CF8331B7EE68FD8");
});

test("parsea la respuesta de rango e ignora padding", () => {
  const respuesta = [
    "0018A45C4D1DEF81644B54AB7F969B88D65:1",
    "1E4C9B93F3F0682250B6CF8331B7EE68FD8:3861493",
    "002A8A1F0C7D9D77D8E4F7E2C6A7B1C2D3:0",
  ].join("\r\n");
  assert.equal(parsearRango(respuesta, "1E4C9B93F3F0682250B6CF8331B7EE68FD8"), 3861493);
  assert.equal(parsearRango(respuesta, "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF"), 0);
  assert.equal(parsearRango("", "ABC"), 0);
});

test("consulta HIBP enviando solo el prefijo, sin API key", async () => {
  let capturada = null;
  const fetchFalso = async (url, opciones) => {
    capturada = { url, opciones };
    return {
      ok: true,
      status: 200,
      text: async () => "1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\r\n",
    };
  };
  const r = await consultarHIBP("password", { fetchImpl: fetchFalso });
  assert.deepEqual(r, { ok: true, comprometida: true, conteo: 42 });
  assert.equal(capturada.url, "https://api.pwnedpasswords.com/range/5BAA6");
  assert.equal(capturada.url.includes("1E4C9B93"), false);
  assert.equal(capturada.opciones.headers["Add-Padding"], "true");
  assert.equal(Object.keys(capturada.opciones.headers).some((k) => /key/i.test(k)), false);
});

test("consulta no comprometida y errores honestos", async () => {
  const sinCoincidencia = async () => ({
    ok: true,
    status: 200,
    text: async () => "0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n",
  });
  const r = await consultarHIBP("password", { fetchImpl: sinCoincidencia });
  assert.deepEqual(r, { ok: true, comprometida: false, conteo: 0 });

  const httpError = async () => ({ ok: false, status: 429, text: async () => "" });
  assert.deepEqual(await consultarHIBP("password", { fetchImpl: httpError }), { ok: false, error: "http_429" });

  const redError = async () => { throw new Error("offline"); };
  assert.deepEqual(await consultarHIBP("password", { fetchImpl: redError }), { ok: false, error: "red" });

  const abortado = async () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
  assert.deepEqual(await consultarHIBP("password", { fetchImpl: abortado }), { ok: false, error: "timeout" });

  assert.deepEqual(await consultarHIBP("", { fetchImpl: sinCoincidencia }), { ok: false, error: "password_vacia" });
});
