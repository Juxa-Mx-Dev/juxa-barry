"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TIPOS_SYNC, resolverConflicto, empaquetarSync, planSync } = require("./sync-core");

test("resolverConflicto last-write-wins por updatedAt", () => {
  const viejo = { id: "a", updatedAt: 100, deviceId: "d1" };
  const nuevo = { id: "a", updatedAt: 200, deviceId: "d2" };
  assert.equal(resolverConflicto(viejo, nuevo), nuevo);
  assert.equal(resolverConflicto(nuevo, viejo), nuevo);
});

test("resolverConflicto empate → deviceId mayor (determinista)", () => {
  const a = { id: "a", updatedAt: 100, deviceId: "d1" };
  const b = { id: "a", updatedAt: 100, deviceId: "d2" };
  assert.equal(resolverConflicto(a, b), b);
  assert.equal(resolverConflicto(b, a), b);
});

test("empaquetarSync es zero-knowledge (sin plaintext)", () => {
  const item = {
    id: "x", tipo: "passwords", ciphertext: "ENC", nonce: "n1", version: 2, updatedAt: 10, deviceId: "d1",
    password: "secreto-en-claro", url: "https://a.com", title: "A",
  };
  const p = empaquetarSync(item);
  assert.equal(p.ciphertext, "ENC");
  assert.equal(p.nonce, "n1");
  assert.equal(p.password, undefined);
  assert.equal(p.url, undefined);
  assert.equal(p.title, undefined);
  assert.equal(JSON.stringify(p).includes("secreto-en-claro"), false);
});

test("empaquetarSync rechaza sin ciphertext/nonce", () => {
  assert.equal(empaquetarSync({ id: "x" }), null);
  assert.equal(empaquetarSync(null), null);
});

test("planSync mezcla local+remoto resolviendo conflictos", () => {
  const local = [{ id: "a", updatedAt: 100, deviceId: "d1", ciphertext: "L", nonce: "n" }];
  const remoto = [
    { id: "a", updatedAt: 50, deviceId: "d2" },
    { id: "b", updatedAt: 90, deviceId: "d2" },
  ];
  const plan = planSync(local, remoto);
  assert.equal(plan.length, 2);
  assert.equal(plan.find((i) => i.id === "a").updatedAt, 100); // local gana
  assert.equal(plan.find((i) => i.id === "b").updatedAt, 90); // remoto nuevo
});

test("TIPOS_SYNC definidos", () => {
  assert.deepEqual([...TIPOS_SYNC], ["bookmarks", "history", "passwords", "sessions"]);
});
