"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ProfileStore } = require("./profile-store");

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-profile-"));
  return new ProfileStore(path.join(dir, "profiles.json"));
}

test("perfil principal por defecto y partición aislada", () => {
  const s = store();
  assert.equal(s.active().id, "principal");
  assert.equal(s.partitionFor("principal"), "persist:barry-principal");
});

test("crea perfiles, cambia activo y persiste", () => {
  const s = store();
  const nuevo = s.create("Trabajo");
  assert.ok(nuevo.id.startsWith("p_"));
  assert.equal(s.setActive(nuevo.id), true);
  const recargado = new ProfileStore(s.file);
  assert.equal(recargado.active().name, "Trabajo");
  assert.equal(recargado.list().length, 2);
});

test("renombra y rechaza activo inexistente", () => {
  const s = store();
  assert.equal(s.setActive("nope"), false);
  assert.equal(s.rename("principal", "Casa"), true);
  assert.equal(s.active().name, "Casa");
});
