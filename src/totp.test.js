"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  base32Codificar,
  base32Decodificar,
  normalizarSecreto,
  parsearOtpauth,
  crearOtpauth,
  generarTOTP,
  verificarTOTP,
  segundosRestantes,
} = require("./totp");

const SECRETO_SHA1 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"

test("base32 RFC 4648 sin padding", () => {
  assert.equal(base32Codificar(Buffer.from("foo")), "MZXW6");
  assert.equal(base32Codificar(Buffer.from("foobar")), "MZXW6YTBOI");
  assert.equal(base32Decodificar("MZXW6").toString(), "foo");
  assert.equal(base32Decodificar("mzxw6ytboi").toString(), "foobar");
  assert.equal(normalizarSecreto("jbsw y3dp ehpk 3pxp"), "JBSWY3DPEHPK3PXP");
  assert.throws(() => base32Decodificar("no-base32!"), /base32_invalido/);
});

test("TOTP RFC 6238 con SHA-1 y 8 dígitos", () => {
  const vectores = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [segundos, esperado] of vectores) {
    const codigo = generarTOTP(SECRETO_SHA1, {
      timestamp: segundos * 1000,
      digitos: 8,
      periodo: 30,
      algoritmo: "SHA1",
    });
    assert.equal(codigo, esperado, `timestamp ${segundos}`);
  }
});

test("TOTP RFC 6238 con SHA-256", () => {
  const secreto = base32Codificar(Buffer.from("12345678901234567890123456789012"));
  const codigo = generarTOTP(secreto, {
    timestamp: 59 * 1000,
    digitos: 8,
    periodo: 30,
    algoritmo: "SHA256",
  });
  assert.equal(codigo, "46119246");
});

test("parsea otpauth://totp con issuer, algoritmo, dígitos y periodo", () => {
  const uri = "otpauth://totp/ACME%20Co:ana?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60";
  const parsed = parsearOtpauth(uri);
  assert.equal(parsed.secreto, "JBSWY3DPEHPK3PXP");
  assert.equal(parsed.emisor, "ACME Co");
  assert.equal(parsed.cuenta, "ana");
  assert.equal(parsed.algoritmo, "SHA256");
  assert.equal(parsed.digitos, 8);
  assert.equal(parsed.periodo, 60);
});

test("crearOtpauth conserva los parámetros al reparsear", () => {
  const uri = crearOtpauth({
    secreto: "JBSWY3DPEHPK3PXP",
    emisor: "ACME Co",
    cuenta: "ana",
    algoritmo: "SHA1",
    digitos: 6,
    periodo: 30,
  });
  assert.match(uri, /^otpauth:\/\/totp\/ACME%20Co:ana\?/);
  const parsed = parsearOtpauth(uri);
  assert.equal(parsed.emisor, "ACME Co");
  assert.equal(parsed.cuenta, "ana");
  assert.equal(parsed.secreto, "JBSWY3DPEHPK3PXP");
});

test("verifica códigos dentro de la ventana y rechaza fuera", () => {
  const t = 1111111109 * 1000;
  const codigo = generarTOTP(SECRETO_SHA1, { timestamp: t + 30_000, digitos: 8 });
  assert.equal(verificarTOTP(SECRETO_SHA1, codigo, { timestamp: t, digitos: 8, ventana: 1 }), true);
  assert.equal(verificarTOTP(SECRETO_SHA1, codigo, { timestamp: t, digitos: 8, ventana: 0 }), false);
  assert.equal(verificarTOTP(SECRETO_SHA1, "00000000", { timestamp: t, digitos: 8 }), false);
  assert.equal(verificarTOTP(SECRETO_SHA1, "abc", { timestamp: t, digitos: 8 }), false);
});

test("segundos restantes respeta el borde del periodo", () => {
  assert.equal(segundosRestantes(30, 59_999), 1);
  assert.equal(segundosRestantes(30, 60_000), 30);
  assert.equal(segundosRestantes(60, 0), 60);
});

test("rechaza HOTP, secretos y algoritmos inválidos", () => {
  assert.throws(() => parsearOtpauth("otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP"), /hotp_no_soportado/);
  assert.throws(() => parsearOtpauth("otpauth://totp/x?secret=!!!"), /base32_invalido/);
  assert.throws(() => generarTOTP("JBSWY3DPEHPK3PXP", { algoritmo: "MD5" }), /algoritmo_invalido/);
  assert.throws(() => generarTOTP("JBSWY3DPEHPK3PXP", { digitos: 9 }), /parametro_invalido/);
});
