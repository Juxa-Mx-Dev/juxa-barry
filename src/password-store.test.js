"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PasswordStore } = require("./password-store");

class SafeFake {
  isEncryptionAvailable() { return true; }
  encryptString(v) { return Buffer.from(`enc:${v}`, "utf8"); }
  decryptString(b) { return Buffer.from(b).toString("utf8").replace(/^enc:/, ""); }
}

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-pw-"));
  return new PasswordStore(path.join(dir, "passwords.json"), new SafeFake());
}

test("guarda y descifra una contraseña", () => {
  const s = store();
  const r = s.save({ origin: "https://example.com", username: "ana", password: "secreto" });
  assert.equal(r.ok, true);
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].username, "ana");
  const raw = fs.readFileSync(s.file, "utf8");
  assert.equal(raw.includes("secreto"), false);
});

test("elimina entradas y rechaza incompletas", () => {
  const s = store();
  const r = s.save({ origin: "https://a.example", username: "u", password: "p" });
  assert.equal(s.remove(r.id), true);
  assert.equal(s.list().length, 0);
  assert.equal(s.save({ origin: "", username: "u", password: "p" }).ok, false);
});

test("sin cifrado disponible no guarda", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-pw2-"));
  const s = new PasswordStore(path.join(dir, "p.json"), { isEncryptionAvailable: () => false });
  assert.equal(s.save({ origin: "https://x.example", username: "u", password: "p" }).ok, false);
});
