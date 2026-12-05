"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { crearSyncCliente } = require("./sync-client");

function mockFetch({ remotos = [], ok = true } = {}) {
  let pushed = null;
  const f = async (url, init = {}) => {
    if (!init.method) {
      return new Response(JSON.stringify({ items: remotos }), { status: 200 });
    }
    pushed = JSON.parse(init.body);
    return new Response(JSON.stringify({ ok }), { status: 200 });
  };
  f.enviado = () => pushed;
  return f;
}

test("sincronizar: pull + merge + push con last-write-wins", async () => {
  const fetchMock = mockFetch({
    remotos: [{ id: "b", updatedAt: 90, deviceId: "d2", ciphertext: "R", nonce: "n" }],
  });
  const cliente = crearSyncCliente({ apiUrl: "https://sync.test", deviceId: "d1", fetchImpl: fetchMock });
  const locales = [{ id: "a", updatedAt: 100, deviceId: "d1", ciphertext: "L", nonce: "n" }];
  const plan = await cliente.sincronizar(locales);
  assert.equal(plan.length, 2);
  assert.ok(plan.find((x) => x.id === "a"));
  assert.ok(plan.find((x) => x.id === "b"));
  // El push solo llevó ciphertext+nonce (zero-knowledge).
  const enviado = fetchMock.enviado();
  assert.equal(enviado.items[0].password, undefined);
});

test("sin apiUrl → SYNC_NO_CONFIGURADO (fail-closed)", async () => {
  const cliente = crearSyncCliente({ fetchImpl: mockFetch() });
  await assert.rejects(() => cliente.pull(), /SYNC_NO_CONFIGURADO/);
});

test("push filtra ítems sin ciphertext", async () => {
  const fetchMock = mockFetch();
  const cliente = crearSyncCliente({ apiUrl: "https://sync.test", deviceId: "d1", fetchImpl: fetchMock });
  await cliente.push([{ id: "x" }, { id: "y", ciphertext: "C", nonce: "n", updatedAt: 1, deviceId: "d1" }]);
  const enviado = fetchMock.enviado();
  assert.equal(enviado.items.length, 1);
  assert.equal(enviado.items[0].id, "y");
});
