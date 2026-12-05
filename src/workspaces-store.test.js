"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { WorkspacesStore } = require("./workspaces-store");

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-ws-"));
  return path.join(dir, "workspaces.json");
}

test("guarda, activa y persiste workspaces", () => {
  const f = tmpFile();
  const store = new WorkspacesStore(f);
  store.guardarWorkspace("w1", "Trabajo", ["https://a.com", "https://b.com"]);
  store.guardarWorkspace("w2", "Personal", ["https://c.com"]);
  assert.equal(store.list().length, 2);
  store.activar("w2");
  assert.equal(store.activo.id, "w2");
  const store2 = new WorkspacesStore(f);
  assert.equal(store2.list().length, 2);
  assert.equal(store2.activo.id, "w2");
});

test("elimina workspace", () => {
  const f = tmpFile();
  const store = new WorkspacesStore(f);
  store.guardarWorkspace("w1", "A", ["https://a.com"]);
  assert.equal(store.eliminar("w1"), true);
  assert.equal(store.list().length, 0);
});
