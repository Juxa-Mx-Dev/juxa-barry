"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { crearWorkspace, activarWorkspace, workspaceActivo, agregarTabAWorkspace } = require("./workspaces-core");

test("crearWorkspace valida id/nombre y filtra urls", () => {
  assert.equal(crearWorkspace({ id: "", nombre: "X" }), null);
  const ws = crearWorkspace({ id: "w1", nombre: "Trabajo", tabs: ["https://a.com", "javascript:x", "file:///x"] });
  assert.deepEqual(ws.tabs, ["https://a.com", "file:///x"]);
});

test("activarWorkspace marca exactamente uno", () => {
  const ws = [
    { id: "w1", nombre: "A", tabs: [], activo: true },
    { id: "w2", nombre: "B", tabs: [], activo: false },
  ];
  const out = activarWorkspace(ws, "w2");
  assert.equal(out.filter((w) => w.activo).length, 1);
  assert.equal(workspaceActivo(out).id, "w2");
});

test("agregarTabAWorkspace dedupe y valida", () => {
  const ws = crearWorkspace({ id: "w1", nombre: "A", tabs: ["https://a.com"] });
  const ws2 = agregarTabAWorkspace(ws, "https://a.com");
  assert.equal(ws2.tabs.length, 1);
  const ws3 = agregarTabAWorkspace(ws, "https://b.com");
  assert.equal(ws3.tabs.length, 2);
  assert.equal(agregarTabAWorkspace(ws, "javascript:x").tabs.length, 1);
});
