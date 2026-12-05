"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearVaultCompartido } = require("./vault-shared");

function mockVault() {
  const store = new Map();
  const f = async (url, init = {}) => {
    const u = new URL(url);
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      const id = "it_" + (store.size + 1);
      store.set(id, { id, ...body });
      return new Response(JSON.stringify({ id }), { status: 200 });
    }
    const m = u.pathname.match(/\/items\/(.+)/);
    if (m) {
      const it = store.get(decodeURIComponent(m[1]));
      return it ? new Response(JSON.stringify(it), { status: 200 }) : new Response("{}", { status: 404 });
    }
    return new Response(JSON.stringify({ items: [...store.values()] }), { status: 200 });
  };
  return f;
}

test("vault compartido v1: crear → leer round-trip (ciphertext, sin plaintext)", async () => {
  const fetchMock = mockVault();
  const v = crearVaultCompartido({ apiUrl: "https://vault.test", token: "jwt", teamId: "t1", fetchImpl: fetchMock });
  const item = { type: "login", name: "Portada", origin: "a.com", username: "u", password: "s3cr3t" };
  const { id } = await v.crear("master", item);
  assert.ok(id);
  const leido = await v.leer("master", id);
  assert.deepEqual(leido, item);
});

test("vault compartido: exige config (fail-closed)", async () => {
  const v = crearVaultCompartido({});
  await assert.rejects(() => v.listar(), /VAULT_COMPARTIDO_NO_CONFIGURADO/);
});

test("vault compartido: no expone plaintext en red (ciphertext en body)", async () => {
  let cuerpo = null;
  const fetchMock = async (url, init = {}) => {
    if (init.method === "POST") { cuerpo = init.body; return new Response(JSON.stringify({ id: "x" }), { status: 200 }); }
    return new Response("{}", { status: 200 });
  };
  const v = crearVaultCompartido({ apiUrl: "https://vault.test", token: "jwt", teamId: "t1", fetchImpl: fetchMock });
  await v.crear("master", { name: "n", password: "PLAINTEXT_SECRETO" });
  assert.ok(cuerpo);
  assert.equal(cuerpo.includes("PLAINTEXT_SECRETO"), false);
});
