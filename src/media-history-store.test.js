"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { MediaHistoryStore, normalizarEntrada } = require("./media-history-store");

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-media-"));
  return path.join(dir, "media-history.json");
}

test("normalizarEntrada valida http(s) y título", () => {
  assert.equal(normalizarEntrada({ url: "ftp://x" }), null);
  assert.equal(normalizarEntrada({ url: "https://youtube.com/watch?v=1" }).title, "https://youtube.com/watch?v=1");
});

test("agrega, dedupe por url y persiste", () => {
  const f = tmpFile();
  const store = new MediaHistoryStore(f);
  store.agregar({ url: "https://a.com/v", title: "A" });
  store.agregar({ url: "https://b.com/v", title: "B" });
  store.agregar({ url: "https://a.com/v", title: "A2" });
  assert.equal(store.list().length, 2);
  assert.equal(store.list()[0].title, "A2"); // dedupe mueve al frente
  const b = new MediaHistoryStore(f);
  assert.equal(b.list().length, 2);
});
