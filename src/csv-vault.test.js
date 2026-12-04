"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parsearCSV,
  detectarFormato,
  importarCSV,
  exportarCSV,
} = require("./csv-vault");

test("parser CSV soporta comas, comillas y saltos dentro de campos", () => {
  const filas = parsearCSV('a,"b,c","d""e","linea\nnueva"\r\nf,g,h,i\r\n');
  assert.deepEqual(filas, [
    ["a", "b,c", 'd"e', "linea\nnueva"],
    ["f", "g", "h", "i"],
  ]);
});

test("detecta Chrome, Bitwarden y Barry", () => {
  assert.equal(detectarFormato(["name", "url", "username", "password", "note"]), "chrome");
  assert.equal(detectarFormato(["folder", "favorite", "type", "name", "notes", "fields", "reprompt", "login_uri", "login_username", "login_password", "login_totp"]), "bitwarden");
  assert.equal(detectarFormato(["name", "origin", "username", "password", "note", "totp"]), "barry");
  assert.equal(detectarFormato(["foo", "bar"]), "desconocido");
});

test("importa CSV de Chrome con BOM y CRLF", () => {
  const csv = "\uFEFFname,url,username,password,note\r\nGitHub,https://github.com,ana,secreto,nota\r\nVacía,https://x.example,,";
  const resultado = importarCSV(csv);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.formato, "chrome");
  assert.equal(resultado.entradas.length, 1);
  assert.deepEqual(resultado.entradas[0], {
    name: "GitHub",
    origin: "https://github.com",
    username: "ana",
    password: "secreto",
    note: "nota",
  });
  assert.equal(resultado.invalidas, 1);
});

test("importa CSV de Bitwarden, ignora tipos no login y conserva TOTP", () => {
  const csv = [
    "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp",
    'Personal,0,login,Banco,"nota, con coma",,0,https://banco.example,ana,clave,otpauth://totp/Banco:ana?secret=JBSWY3DPEHPK3PXP',
    "Personal,0,note,Nota,,,0,,,, ",
  ].join("\r\n");
  const resultado = importarCSV(csv);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.formato, "bitwarden");
  assert.equal(resultado.entradas.length, 1);
  assert.equal(resultado.entradas[0].note, "nota, con coma");
  assert.equal(resultado.entradas[0].totp.startsWith("otpauth://"), true);
  assert.equal(resultado.ignoradas, 1);
});

test("exporta Chrome con escapes y vuelve a importar", () => {
  const csv = exportarCSV([
    { name: "A, B", origin: "https://a.example", username: 'ana"x', password: "p,a\ns", note: "n" },
  ], "chrome");
  assert.equal(csv.split("\r\n")[0], "name,url,username,password,note");
  assert.equal(csv.includes('"A, B"'), true);
  assert.equal(csv.includes('"ana""x"'), true);
  const vuelta = importarCSV(csv);
  assert.equal(vuelta.ok, true);
  assert.equal(vuelta.entradas[0].username, 'ana"x');
  assert.equal(vuelta.entradas[0].password, "p,a\ns");
});

test("exporta Bitwarden con TOTP y vuelve a importar", () => {
  const totp = "otpauth://totp/ACME:ana?secret=JBSWY3DPEHPK3PXP&issuer=ACME";
  const csv = exportarCSV([
    { name: "ACME", origin: "https://acme.example", username: "ana", password: "clave", note: "", totp },
  ], "bitwarden");
  assert.equal(csv.split("\r\n")[0].split(",").length, 11);
  const vuelta = importarCSV(csv);
  assert.equal(vuelta.ok, true);
  assert.equal(vuelta.entradas[0].totp, totp);
});

test("un CSV sin cabecera reconocible devuelve error honesto", () => {
  const resultado = importarCSV("foo,bar\n1,2");
  assert.deepEqual(resultado, { ok: false, error: "formato_desconocido" });
  assert.deepEqual(importarCSV(""), { ok: false, error: "csv_vacio" });
});
