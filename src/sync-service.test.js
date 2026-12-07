"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { crearSyncService } = require("./sync-service");
const { derivarDeCodigo, idCable, cifrarItem } = require("./sync-e2e");
const { empaquetarSync } = require("./sync-core");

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

// Servidor con acceso al store subyacente, para inyectar ítems legacy.
function mockServerConStore() {
  const store = new Map(); // owner → Map(id → item)
  const fetch = async (_url, opts = {}) => {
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
  return { fetch, store };
}

test("privacidad: ningún body de red contiene la URL en claro", async () => {
  const server = mockServer();
  const bodies = [];
  const fetchImpl = async (url, opts = {}) => {
    if (opts.method === "POST") bodies.push(opts.body || "");
    return server(url, opts);
  };
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl });
  A.emparejar(CODIGO, RAPIDO);
  await A.sincronizar([{ id: "https://secreta.example/x", updatedAt: 1, tipo: "bookmark", datos: { url: "https://secreta.example/x", title: "X" } }]);
  assert.ok(bodies.length > 0);
  for (const b of bodies) assert.equal(b.includes("https://secreta.example/x"), false);
});

test("round-trip: id opaco en el servidor, id lógico recuperado", async () => {
  const { fetch, store } = mockServerConStore();
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: fetch });
  A.emparejar(CODIGO, RAPIDO);
  const estado = await A.sincronizar([{ id: "https://a.com", updatedAt: 1, tipo: "bookmark", datos: { url: "https://a.com", title: "A" } }]);

  assert.equal(estado.length, 1);
  assert.equal(estado[0].id, "https://a.com"); // id lógico
  assert.deepEqual(estado[0].datos, { url: "https://a.com", title: "A" });

  // Lo guardado en el servidor usa un id opaco, no la URL.
  const b = store.get(derivarDeCodigo(CODIGO, RAPIDO).syncId);
  const ids = [...b.keys()];
  assert.equal(ids.length, 1);
  assert.equal(ids[0].includes("https://a.com"), false);
  assert.match(ids[0], /^v2_/);
});

test("tombstone: borrado viaja cifrado y se propaga sin id en claro", async () => {
  const server = mockServer();
  const bodies = [];
  const fetchImpl = async (url, opts = {}) => {
    if (opts.method === "POST") bodies.push(opts.body || "");
    return server(url, opts);
  };
  const A = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl });
  const B = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-B", fetchImpl });
  A.emparejar(CODIGO, RAPIDO);
  B.emparejar(CODIGO, RAPIDO);

  await A.sincronizar([{ id: "https://a.com", updatedAt: 1, datos: { url: "https://a.com" } }]);
  await B.sincronizar([]);
  const estadoB = await B.sincronizar([{ id: "https://a.com", updatedAt: 2, deleted: true }]);

  assert.equal(estadoB.length, 1);
  assert.equal(estadoB[0].id, "https://a.com");
  assert.equal(estadoB[0].deleted, true);
  assert.equal(estadoB[0].datos, null);
  for (const b of bodies) assert.equal(b.includes("https://a.com"), false);
});

test("compatibilidad: ítem legacy (id en claro) se lee", async () => {
  const par = derivarDeCodigo(CODIGO, RAPIDO);
  const { fetch, store } = mockServerConStore();
  const sobre = cifrarItem(par.encKey, { url: "https://legacy.com", title: "Legacy" });
  const legacy = empaquetarSync({ id: "https://legacy.com", updatedAt: 5, tipo: "bookmarks", deviceId: "dev-old", ...sobre });
  store.set(par.syncId, new Map([[legacy.id, legacy]]));

  const svc = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: fetch });
  svc.emparejar(CODIGO, RAPIDO);
  const estado = await svc.sincronizar([]);
  const item = estado.find((x) => x.id === "https://legacy.com");
  assert.ok(item);
  assert.equal(item.deleted, false);
  assert.deepEqual(item.datos, { url: "https://legacy.com", title: "Legacy" });
});

test("compatibilidad: legacy y nuevo del mismo id lógico → gana updatedAt mayor, sin duplicar", async () => {
  const par = derivarDeCodigo(CODIGO, RAPIDO);
  const { fetch, store } = mockServerConStore();
  const sobreLegacy = cifrarItem(par.encKey, { url: "https://legacy.com", title: "Viejo" });
  const legacy = empaquetarSync({ id: "https://legacy.com", updatedAt: 5, tipo: "bookmarks", deviceId: "dev-old", ...sobreLegacy });
  const idOpaco = idCable(par.idKey, "https://legacy.com");
  const sobreNuevo = cifrarItem(par.encKey, { id: "https://legacy.com", url: "https://legacy.com", title: "Nuevo" });
  const nuevo = empaquetarSync({ id: idOpaco, updatedAt: 10, tipo: "bookmarks", deviceId: "dev-new", ...sobreNuevo });
  store.set(par.syncId, new Map([[legacy.id, legacy], [nuevo.id, nuevo]]));

  const svc = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: fetch });
  svc.emparejar(CODIGO, RAPIDO);
  const estado = await svc.sincronizar([]);
  const matches = estado.filter((x) => x.id === "https://legacy.com");
  assert.equal(matches.length, 1);
  assert.equal(matches[0].datos.title, "Nuevo");
});

test("compatibilidad: tombstone nuevo no resucita ítem legacy", async () => {
  const par = derivarDeCodigo(CODIGO, RAPIDO);
  const { fetch, store } = mockServerConStore();
  const sobreLegacy = cifrarItem(par.encKey, { url: "https://legacy.com", title: "Viejo" });
  const legacy = empaquetarSync({ id: "https://legacy.com", updatedAt: 5, tipo: "bookmarks", deviceId: "dev-old", ...sobreLegacy });
  const idOpaco = idCable(par.idKey, "https://legacy.com");
  const sobreTomb = cifrarItem(par.encKey, { id: "https://legacy.com", deleted: true });
  const tomb = empaquetarSync({ id: idOpaco, updatedAt: 10, tipo: "bookmarks", deviceId: "dev-new", ...sobreTomb });
  store.set(par.syncId, new Map([[legacy.id, legacy], [tomb.id, tomb]]));

  const svc = crearSyncService({ baseUrl: "http://mock", deviceId: "dev-A", fetchImpl: fetch });
  svc.emparejar(CODIGO, RAPIDO);
  const estado = await svc.sincronizar([]);
  const matches = estado.filter((x) => x.id === "https://legacy.com");
  assert.equal(matches.length, 1);
  assert.equal(matches[0].deleted, true);
  assert.equal(matches[0].datos, null);
});

test("tombstone: el sobre enviado conserva deleted=true y no expone la URL", async () => {
  const { crearSyncService } = require("./sync-service");
  const cuerpos = [];
  const fetchImpl = async (_u, o = {}) => {
    if (o.body) cuerpos.push(o.body);
    return { ok: true, json: async () => ({ items: [] }) };
  };
  const s = crearSyncService({ baseUrl: "http://x", deviceId: "d1", fetchImpl });
  s.emparejar("ABCD-EFGH-1234");
  await s.sincronizar([{ id: "https://borrado.example", updatedAt: 5, deleted: true }]);
  assert.equal(JSON.parse(cuerpos[0]).items[0].deleted, true);
  assert.ok(!cuerpos[0].includes("borrado.example"));
});
