"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { crearSyncService } = require("./sync-service");

const RAPIDO = { N: 1024 };
const CODIGO = "ABCD-EFGH-IJKL";

// Servidor `/sync` en memoria que replica el backend (aislamiento por owner + LWW).
function mockServer() {
  const store = new Map(); // owner → Map(id → item)
  return async (_url, opts = {}) => {
    const owner = opts.headers && opts.headers["x-sync-owner"];
    if (opts.method === "POST") {
      const body = JSON.parse(opts.body || "{}");
      const b = store.get(owner) || new Map();
      for (const it of body.items || []) {
        const prev = b.get(it.id);
        if (!prev || (it.updatedAt || 0) >= (prev.updatedAt || 0)) b.set(it.id, it);
      }
      store.set(owner, b);
      return { ok: true, json: async () => ({ ok: true, aplicados: (body.items || []).length }) };
    }
    const b = store.get(owner) || new Map();
    return { ok: true, json: async () => ({ items: [...b.values()] }) };
  };
}

test("sync E2E: dos dispositivos con el mismo código convergen", async () => {
  const server = mockServer();
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: server });
  const B = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-B", fetchImpl: server });
  A.emparejar(CODIGO, RAPIDO);
  B.emparejar(CODIGO, RAPIDO);

  await A.sincronizar([{ id: "bm1", updatedAt: 1, tipo: "bookmark", datos: { url: "https://a.com" } }]);
  const estadoB = await B.sincronizar([{ id: "bm2", updatedAt: 2, tipo: "bookmark", datos: { url: "https://b.com" } }]);

  const byId = Object.fromEntries(estadoB.map((x) => [x.id, x.datos]));
  assert.deepEqual(byId.bm1, { url: "https://a.com" }); // llegó de A
  assert.deepEqual(byId.bm2, { url: "https://b.com" }); // local de B
});

test("sync E2E: código distinto = buzón distinto (no se ven) y no descifra", async () => {
  const server = mockServer();
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: server });
  const C = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-C", fetchImpl: server });
  A.emparejar(CODIGO, RAPIDO);
  C.emparejar("ZZZZ-ZZZZ-ZZZZ", RAPIDO);

  await A.sincronizar([{ id: "bm1", updatedAt: 1, datos: { url: "https://a.com" } }]);
  const estadoC = await C.sincronizar([]);
  assert.equal(estadoC.length, 0); // buzón vacío para C
});

test("sync E2E: last-write-wins gana el más nuevo entre dispositivos", async () => {
  const server = mockServer();
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: server });
  const B = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-B", fetchImpl: server });
  A.emparejar(CODIGO, RAPIDO);
  B.emparejar(CODIGO, RAPIDO);

  await A.sincronizar([{ id: "bm1", updatedAt: 10, datos: { t: "A-nuevo" } }]);
  const estadoB = await B.sincronizar([{ id: "bm1", updatedAt: 5, datos: { t: "B-viejo" } }]);
  assert.equal(estadoB[0].datos.t, "A-nuevo");
});

test("sync E2E: sin emparejar lanza no_emparejado", async () => {
  const svc = crearSyncService({ baseUrl: "http://mock", deviceId: "x", fetchImpl: async () => ({ ok: true, json: async () => ({}) }) });
  await assert.rejects(() => svc.sincronizar([]), /no_emparejado/);
});
