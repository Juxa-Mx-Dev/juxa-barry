"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SettingsStore } = require("./settings-store");

function archivo() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "barry-settings-")), "settings.json");
}

test("persiste y recarga settings", () => {
  const file = archivo();
  const store = new SettingsStore(file);
  assert.equal(store.get("searchEngine", "duckduckgo"), "duckduckgo");
  store.set("searchEngine", "google");
  store.set("tema", "dark");
  const recargado = new SettingsStore(file);
  assert.equal(recargado.get("searchEngine"), "google");
  assert.equal(recargado.get("tema"), "dark");
});

test("un archivo corrupto se aparta y arranca vacío", () => {
  const file = archivo();
  fs.writeFileSync(file, "no-json");
  const store = new SettingsStore(file);
  assert.equal(store.get("searchEngine", "duckduckgo"), "duckduckgo");
  const apartados = fs.readdirSync(path.dirname(file)).filter((n) => n.includes(".corrupt-"));
  assert.equal(apartados.length, 1);
});
