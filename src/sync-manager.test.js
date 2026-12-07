"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { crearSyncManager } = require("./sync-manager");

const RAPIDO = { N: 1024 };
const CODIGO = "ABCD-EFGH-IJKL";

// Servidor /sync en memoria (mismo contrato que el backend).
function mockServer() {
  const store = new Map();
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

function mockBookmarks(initial = []) {
  const m = new Map();
  for (const b of initial) m.set(b.url, b);
  return {
    list: () => [...m.values()].map((v) => ({ ...v })),
    has: (url) => m.has(url),
    toggle: ({ url, title } = {}) => {
      if (m.has(url)) m.delete(url);
      else m.set(url, { url, title: title || url, createdAt: new Date(1000).toISOString() });
    },
    remove: (url) => m.delete(url),
    _m: m,
  };
}

function mockHistory(initial = []) {
  const m = new Map();
  for (const h of initial) m.set(h.url, h);
  return {
    list: () => [...m.values()].map((v) => ({ ...v })),
    add: ({ url, title, visitedAt } = {}) => {
      if (typeof url !== "string") return;
      m.set(url, { url, title: title || url, visitedAt: visitedAt || new Date(2000).toISOString() });
    },
    _m: m,
  };
}

function mockStorage() {
  let c = "";
  let snap = "[]";
  return { get: () => c, set: (v) => (c = v), clear: () => (c = ""), getSnapshot: () => snap, setSnapshot: (v) => (snap = v), isHistoryEnabled: () => true };
}

test("manager: emparejar/desemparejar estado", () => {
  const mgr = crearSyncManager({ deviceId: "A", bookmarks: mockBookmarks(), fetchImpl: mockServer(), storage: mockStorage(), baseUrl: "http://mock" });
  assert.equal(mgr.estado().emparejado, false);
  const e = mgr.emparejar(CODIGO, RAPIDO);
  assert.equal(e.emparejado, true);
  assert.match(e.codigo, /^••••/);
  mgr.desemparejar();
  assert.equal(mgr.estado().emparejado, false);
  assert.throws(() => mgr.emparejar("abc"), /codigo_corto/);
});

test("manager: dos dispositivos sincronizan favoritos por código", async () => {
  const server = mockServer();
  const A = crearSyncManager({ deviceId: "dev-A", bookmarks: mockBookmarks([{ url: "https://a.com", title: "A", createdAt: new Date(1000).toISOString() }]), fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  const B = crearSyncManager({ deviceId: "dev-B", bookmarks: mockBookmarks([{ url: "https://b.com", title: "B", createdAt: new Date(2000).toISOString() }]), fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  A.emparejar(CODIGO, RAPIDO);
  B.emparejar(CODIGO, RAPIDO);
  await A.sincronizar();
  const r = await B.sincronizar();
  assert.ok(r.agregados >= 1);
  // B ahora tiene el favorito de A.
  assert.equal(B.estado().emparejado, true);
});

test("manager: sin emparejar sincronizar lanza", async () => {
  const mgr = crearSyncManager({ deviceId: "x", bookmarks: mockBookmarks(), fetchImpl: mockServer(), storage: mockStorage(), baseUrl: "http://mock" });
  await assert.rejects(() => mgr.sincronizar(), /no_emparejado/);
});


test("manager: borrar en un equipo se propaga (tombstone)", async () => {
  const server = mockServer();
  const bmA = mockBookmarks([{ url: "https://a.com", title: "A", createdAt: new Date(1000).toISOString() }]);
  const bmB = mockBookmarks();
  const A = crearSyncManager({ deviceId: "dev-A", bookmarks: bmA, fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  const B = crearSyncManager({ deviceId: "dev-B", bookmarks: bmB, fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  A.emparejar(CODIGO);
  B.emparejar(CODIGO);
  await A.sincronizar(); // sube a.com
  await B.sincronizar(); // B baja a.com
  assert.equal(bmB.has("https://a.com"), true);
  bmA.toggle({ url: "https://a.com" }); // A borra localmente
  await A.sincronizar(); // genera tombstone
  const r = await B.sincronizar(); // B recibe tombstone -> elimina
  assert.equal(bmB.has("https://a.com"), false);
  assert.ok(r.borrados >= 1);
});


test("manager: historial opt-in se sincroniza entre dispositivos", async () => {
  const server = mockServer();
  const A = crearSyncManager({ deviceId: "A", bookmarks: mockBookmarks(), history: mockHistory([{ url: "https://h.com", title: "H", visitedAt: new Date(3000).toISOString() }]), fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  const bmhB = mockHistory();
  const B = crearSyncManager({ deviceId: "B", bookmarks: mockBookmarks(), history: bmhB, fetchImpl: server, storage: mockStorage(), baseUrl: "http://mock" });
  A.emparejar(CODIGO);
  B.emparejar(CODIGO);
  await A.sincronizar();
  await B.sincronizar();
  assert.equal(bmhB._m.has("https://h.com"), true);
});
