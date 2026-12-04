"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PasswordVault, generarContrasena, fortalezaContrasena } = require("./password-vault");
const { PasswordStore } = require("./password-store");
const { importarCSV } = require("./csv-vault");

class SafeFake {
  isEncryptionAvailable() { return true; }
  encryptString(v) { return Buffer.from(`enc:${v}`, "utf8"); }
  decryptString(b) { return Buffer.from(b).toString("utf8").replace(/^enc:/, ""); }
}

class SafeRoto {
  isEncryptionAvailable() { return false; }
  encryptString() { throw new Error("sin llavero"); }
  decryptString() { throw new Error("sin llavero"); }
}

const KDF_RAPIDO = { N: 1024, r: 8, p: 1 };
const MAESTRA = "frase maestra segura";

function carpeta() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "barry-vault-"));
}

function crearBoveda({ dir = carpeta(), legacyFile = null, safeStorage = new SafeFake(), now = () => 1000, lockMs = 5 * 60 * 1000 } = {}) {
  const file = path.join(dir, "passwords-vault-principal.json");
  return {
    file,
    dir,
    vault: new PasswordVault(file, {
      legacyFile,
      safeStorage,
      kdf: KDF_RAPIDO,
      lockMs,
      now,
    }),
  };
}

test("crea, guarda, persiste y no deja contraseñas en claro", () => {
  const { file, vault } = crearBoveda();
  const creado = vault.crear(MAESTRA);
  assert.equal(creado.ok, true);
  assert.equal(vault.estado().desbloqueada, true);
  const guardado = vault.save({ origin: "https://example.com", username: "ana", password: "secreto" });
  assert.equal(guardado.ok, true);
  assert.equal(vault.list().length, 1);
  assert.equal(vault.obtener(guardado.id).password, "secreto");

  const crudo = fs.readFileSync(file, "utf8");
  assert.equal(crudo.includes("secreto"), false);
  assert.equal(crudo.includes("ana"), false);
  assert.equal(JSON.parse(crudo).tipo, "barry-vault");

  const otra = new PasswordVault(file, { kdf: KDF_RAPIDO });
  assert.equal(otra.estado().bloqueada, true);
  assert.throws(() => otra.save({ origin: "https://x.example", password: "x" }), (error) => error.code === "bloqueada");
  assert.deepEqual(otra.desbloquear(MAESTRA), { ok: true, entradas: 1 });
  assert.equal(otra.obtener(guardado.id).password, "secreto");
});

test("rechaza contraseña incorrecta y archivo dañado", () => {
  const { file, vault } = crearBoveda();
  vault.crear(MAESTRA);
  vault.save({ origin: "https://example.com", username: "ana", password: "secreto" });

  const otra = new PasswordVault(file, { kdf: KDF_RAPIDO });
  assert.throws(() => otra.desbloquear("otra frase distinta"), (error) => error.code === "clave_incorrecta");

  const datos = JSON.parse(fs.readFileSync(file, "utf8"));
  datos.cifrado.datos = Buffer.from("alterado").toString("base64");
  fs.writeFileSync(file, JSON.stringify(datos));
  assert.throws(() => otra.desbloquear(MAESTRA), (error) => error.code === "clave_incorrecta");

  fs.writeFileSync(file, "no-json");
  assert.throws(() => otra.desbloquear(MAESTRA), (error) => error.code === "boveda_danada");
});

test("migra el store safeStorage sin perder entradas y conserva respaldo", () => {
  const dir = carpeta();
  const legacyFile = path.join(dir, "passwords-principal.json");
  const legado = new PasswordStore(legacyFile, new SafeFake());
  assert.equal(legado.save({ origin: "https://a.example", username: "ana", password: "vieja" }).ok, true);
  assert.equal(legado.save({ origin: "https://b.example", username: "beto", password: "otra" }).ok, true);

  const { vault } = crearBoveda({ dir, legacyFile });
  const estado = vault.estado();
  assert.equal(estado.migracionPendiente, true);
  assert.equal(estado.legadoEntradas, 2);

  const resultado = vault.crear(MAESTRA);
  assert.equal(resultado.migradas, 2);
  assert.equal(resultado.legadoFallidas, 0);
  assert.equal(vault.list().length, 2);
  assert.equal(vault.obtener(vault.list()[0].id).password, "vieja");
  assert.equal(fs.existsSync(legacyFile), false);
  const respaldos = fs.readdirSync(dir).filter((nombre) => nombre.includes(".migrado-"));
  assert.equal(respaldos.length, 1);
});

test("si el store legado no se puede descifrar no crea una bóveda vacía", () => {
  const dir = carpeta();
  const legacyFile = path.join(dir, "passwords-principal.json");
  const legado = new PasswordStore(legacyFile, new SafeFake());
  legado.save({ origin: "https://a.example", username: "ana", password: "vieja" });

  const { vault } = crearBoveda({ dir, legacyFile, safeStorage: new SafeRoto() });
  assert.throws(() => vault.crear(MAESTRA), (error) => error.code === "legado_ilegible");
  assert.equal(vault.existeArchivo(), false);
  assert.equal(fs.existsSync(legacyFile), true);
});

test("bloquea por inactividad y exige desbloquear otra vez", () => {
  let ahora = 1000;
  const { vault } = crearBoveda({ now: () => ahora, lockMs: 1000 });
  vault.crear(MAESTRA);
  vault.save({ origin: "https://example.com", username: "ana", password: "secreto" });
  ahora += 600;
  assert.equal(vault.touch(), true);
  ahora += 600;
  assert.equal(vault.estado().desbloqueada, true);

  ahora += 500;
  const estado = vault.estado();
  assert.equal(estado.bloqueada, true);
  assert.equal(vault.list().length, 0);
  assert.throws(() => vault.save({ origin: "https://x.example", password: "x" }), (error) => error.code === "bloqueada");

  vault.desbloquear(MAESTRA);
  assert.equal(vault.list().length, 1);
});

test("importa CSV, deduplica y exporta en ambos formatos", () => {
  const { vault } = crearBoveda();
  vault.crear(MAESTRA);
  const csv = [
    "name,url,username,password,note",
    "GitHub,https://github.com,ana,secreto,nota",
    "Correo,https://mail.example,beto,clave,",
  ].join("\r\n");
  const parsed = importarCSV(csv);
  assert.equal(parsed.ok, true);
  const resumen = vault.importar(parsed.entradas);
  assert.equal(resumen.importadas, 2);
  assert.equal(resumen.invalidas, 0);
  assert.equal(vault.list().length, 2);

  const repetido = vault.importar(parsed.entradas);
  assert.equal(repetido.importadas, 0);
  assert.equal(repetido.omitidas, 2);

  const chrome = vault.exportarCSV("chrome");
  assert.match(chrome, /^name,url,username,password,note\r\n/);
  assert.equal(chrome.includes("secreto"), true);
  const bitwarden = vault.exportarCSV("bitwarden");
  assert.match(bitwarden, /^folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\r\n/);
});

test("exporta e importa cifrado entre bóvedas con la misma maestra", () => {
  const origen = crearBoveda();
  origen.vault.crear(MAESTRA);
  origen.vault.save({
    origin: "https://banco.example",
    username: "ana",
    password: "clave",
    totp: "otpauth://totp/Banco:ana?secret=JBSWY3DPEHPK3PXP&issuer=Banco",
  });
  const sobre = origen.vault.exportarCifrado();
  assert.equal(sobre.includes("clave"), false);
  assert.equal(JSON.parse(sobre).tipo, "barry-vault-export");

  const destino = crearBoveda();
  destino.vault.crear(MAESTRA);
  const resumen = destino.vault.importarCifrado(sobre, MAESTRA);
  assert.equal(resumen.importadas, 1);
  assert.equal(destino.vault.list().length, 1);
  assert.equal(destino.vault.list()[0].tieneTotp, true);
  assert.throws(
    () => destino.vault.importarCifrado(sobre, "otra frase distinta"),
    (error) => error.code === "clave_incorrecta",
  );
});

test("guarda TOTP, genera código sin revelar el secreto y valida entradas", () => {
  const { vault } = crearBoveda();
  vault.crear(MAESTRA);
  const r = vault.save({
    origin: "https://acme.example",
    username: "ana",
    password: "clave",
    totp: "otpauth://totp/ACME:ana?secret=JBSWY3DPEHPK3PXP&issuer=ACME&digits=6&period=30",
  });
  const [entrada] = vault.list();
  assert.equal(entrada.id, r.id);
  assert.equal(entrada.tieneTotp, true);
  assert.equal(Object.prototype.hasOwnProperty.call(entrada, "totp"), false);
  const codigo = vault.codigoTOTP(r.id);
  assert.match(codigo.code, /^\d{6}$/);
  assert.equal(codigo.periodo, 30);
  assert.equal(codigo.restantes >= 1 && codigo.restantes <= 30, true);
  assert.equal(vault.obtener(r.id).totp.startsWith("otpauth://totp/"), true);

  assert.throws(
    () => vault.save({ origin: "https://x.example", password: "x", totp: "no-es-totp!" }),
    (error) => error.code === "totp_invalido",
  );
  assert.throws(
    () => vault.save({ origin: "", password: "x" }),
    (error) => error.code === "incompleto",
  );
});

test("estado, bloqueo manual y borrado de entradas", () => {
  const { vault } = crearBoveda();
  assert.equal(vault.estado().existe, false);
  assert.throws(() => vault.desbloquear(MAESTRA), (error) => error.code === "sin_vault");
  assert.throws(() => vault.crear("corta"), (error) => error.code === "maestra_corta");
  assert.equal(vault.existeArchivo(), false);
  vault.crear(MAESTRA);
  const guardada = vault.save({ origin: "https://example.com", username: "ana", password: "secreto" });
  assert.equal(vault.estado().entradas.length, 1);
  assert.equal(vault.remove(guardada.id), true);
  assert.equal(vault.remove(guardada.id), false);
  assert.equal(vault.list().length, 0);
  assert.equal(vault.bloquear(), true);
  assert.equal(vault.estado().bloqueada, true);
});

test("genera contraseñas fuertes (longitud, clases, unicidad y sin ambiguos)", () => {
  const p = generarContrasena({ longitud: 20 });
  assert.equal(p.length, 20);
  assert.match(p, /[a-z]/);
  assert.match(p, /[A-Z]/);
  assert.match(p, /[0-9]/);
  assert.match(p, /[^a-zA-Z0-9]/);
  assert.ok(!/[0O1lI]/.test(p), "sin caracteres ambiguos 0/O/1/l/I");
  assert.notEqual(p, generarContrasena({ longitud: 20 }));
  assert.equal(generarContrasena({ longitud: 100 }).length, 64);
  assert.equal(generarContrasena({ longitud: 4 }).length, 8);
  assert.ok(!/[^a-zA-Z0-9]/.test(generarContrasena({ simbolos: false })));
});

test("fortaleza estima la entropía", () => {
  assert.equal(fortalezaContrasena("abc"), "débil");
  assert.equal(fortalezaContrasena("Abcd1234!"), "media");
  assert.equal(fortalezaContrasena(generarContrasena({ longitud: 16 })), "fuerte");
  assert.equal(fortalezaContrasena(generarContrasena({ longitud: 20 })), "muy fuerte");
});
