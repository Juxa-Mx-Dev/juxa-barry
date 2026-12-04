"use strict";

/**
 * Tests de precisión de consulta. El caso central: "you" + "tube" debe
 * reconocer YouTube sin secuestrar la búsqueda libre.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const precision = require("./search-precision");

test("normaliza acentos, mayúsculas y espacios", () => {
  assert.equal(precision.normalizar("  YouTUBE  "), "youtube");
  assert.equal(precision.normalizar("Búsqueda   rápida"), "busqueda rapida");
  assert.equal(precision.unirTokens("You Tube"), "youtube");
});

test("Levenshtein acotado", () => {
  assert.equal(precision.levenshtein("youtube", "youtube"), 0);
  assert.ok(precision.levenshtein("yotube", "youtube") <= 2);
  assert.ok(precision.levenshtein("youtub", "youtube") <= 1);
  assert.ok(precision.levenshtein("zzzzzz", "youtube", 2) > 2);
});

test("entidades exactas y alias", () => {
  assert.equal(precision.entidadDe("youtube")?.id, "youtube");
  assert.equal(precision.entidadDe("YouTube")?.id, "youtube");
  assert.equal(precision.entidadDe("yt")?.id, "youtube");
  assert.equal(precision.entidadDe("fb")?.id, "facebook");
  assert.equal(precision.entidadDe("ig")?.id, "instagram");
  assert.equal(precision.entidadDe("whats")?.id, "whatsapp");
  assert.equal(precision.entidadDe("gmail")?.id, "gmail");
});

test("caso reportado: you tube / yotube / youtub", () => {
  assert.equal(precision.entidadDe("you tube")?.id, "youtube");
  assert.equal(precision.entidadDe("youtube")?.id, "youtube");
  assert.equal(precision.entidadDe("yotube")?.id, "youtube");
  assert.equal(precision.entidadDe("youtub")?.id, "youtube");
});

test("you es ambiguo: sugiere pero conserva la consulta", () => {
  const e = precision.entidadDe("you");
  assert.equal(e?.id, "youtube");
  assert.equal(e?.confianza, "sugerencia");
  assert.equal(e?.original, "you");
});

test("autocomplete: you pone YouTube primero y conserva búsqueda libre", () => {
  const s = precision.autocompletar("you");
  assert.equal(s[0].tipo, "entidad");
  assert.equal(s[0].entidad, "youtube");
  assert.ok(s.some((i) => i.tipo === "buscar" && i.consulta === "you"));
});

test("autocomplete: typo y tube", () => {
  const typo = precision.autocompletar("yotube");
  assert.equal(typo[0]?.entidad, "youtube");
  const tube = precision.autocompletar("tube");
  assert.equal(tube[0]?.tipo, "buscar");
});

test("intención navegacional vs informacional", () => {
  assert.equal(precision.intencion("youtube"), "navegacional");
  assert.equal(precision.intencion("you"), "navegacional");
  assert.equal(precision.intencion("comprar tenis"), "transaccional");
  assert.equal(precision.intencion("qué es el amparo"), "informacional");
});
