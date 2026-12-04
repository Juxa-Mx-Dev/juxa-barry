"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { NotesStore, normalizarNota, MAX_TEXTO } = require("./notes-store");

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-notes-"));
  return path.join(dir, "notes.json");
}

test("normalizarNota rechaza vacío y acota longitud", () => {
  assert.equal(normalizarNota({ texto: "   " }), null);
  assert.equal(normalizarNota(null), null);
  const n = normalizarNota({ texto: "a".repeat(MAX_TEXTO + 10) });
  assert.equal(n.texto.length, MAX_TEXTO);
});

test("agrega, lista, actualiza y elimina con persistencia", () => {
  const f = tmpFile();
  const store = new NotesStore(f);
  const n1 = store.agregar("primera nota");
  assert.ok(n1.id);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].texto, "primera nota");

  assert.equal(store.actualizar(n1.id, "nota editada"), true);
  assert.equal(store.list()[0].texto, "nota editada");
  assert.equal(store.actualizar(n1.id, "  "), false);

  assert.equal(store.eliminar(n1.id), true);
  assert.equal(store.list().length, 0);
  assert.equal(store.eliminar("no-existe"), false);

  // Persistencia: un segundo store lee del mismo archivo.
  const store2 = new NotesStore(f);
  assert.equal(store2.list().length, 0);
});

test("persiste entre instancias", () => {
  const f = tmpFile();
  const a = new NotesStore(f);
  a.agregar("hola persistencia");
  const b = new NotesStore(f);
  assert.equal(b.list().length, 1);
  assert.equal(b.list()[0].texto, "hola persistencia");
});
