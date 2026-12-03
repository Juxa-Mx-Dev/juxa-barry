"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clasificarIntencion, normalizarUrl, rankearResultados } = require("./search-ranking");

const resultado = (over = {}) => ({
  titulo: "Resultado",
  url: "https://example.com/a",
  extracto: "Texto",
  fecha: null,
  autoridad: 5,
  score: 1,
  ...over,
});

test("clasifica intención de consulta", () => {
  assert.equal(clasificarIntencion("JUXA"), "navegacional");
  assert.equal(clasificarIntencion("contrato de arrendamiento"), "legal");
  assert.equal(clasificarIntencion("síntomas de gripe"), "salud");
  assert.equal(clasificarIntencion("crédito hipotecario"), "finanzas");
  assert.equal(clasificarIntencion("cerca de mí notaría"), "local");
  assert.equal(clasificarIntencion("comprar laptop"), "transaccional");
  assert.equal(clasificarIntencion("historia de México"), "informacional");
});

test("consulta navegacional JUXA sube juxa.io", () => {
  const { intencion, resultados } = rankearResultados(
    [
      resultado({ titulo: "Otra página", url: "https://otro.example/x", autoridad: 9 }),
      resultado({ titulo: "JUXA", url: "https://juxa.io/", autoridad: 1 }),
    ],
    "JUXA",
  );
  assert.equal(intencion, "navegacional");
  assert.equal(resultados[0].url, "https://juxa.io/");
});

test("legal prioriza .gob sobre blog", () => {
  const { resultados } = rankearResultados(
    [
      resultado({ titulo: "Blog legal", url: "https://blog.example/ley", autoridad: 5 }),
      resultado({ titulo: "Ley Federal del Trabajo", url: "https://www.diputados.gob.mx/leyes", autoridad: 6 }),
    ],
    "Ley Federal del Trabajo",
  );
  assert.ok(resultados[0].url.endsWith("diputados.gob.mx/leyes"));
});

test("dedupe por URL y diversidad máx. 2 por dominio", () => {
  const { resultados } = rankearResultados(
    [
      resultado({ titulo: "A", url: "https://same.example/a?utm_source=x" }),
      resultado({ titulo: "A", url: "https://same.example/a" }),
      resultado({ titulo: "B", url: "https://same.example/b" }),
      resultado({ titulo: "C", url: "https://same.example/c" }),
      resultado({ titulo: "D", url: "https://other.example/d" }),
    ],
    "prueba",
  );
  assert.equal(resultados.length, 3);
  assert.equal(resultados.filter((r) => r.url.includes("same.example")).length, 2);
  assert.ok(resultados.some((r) => r.url.includes("other.example")));
});

test("normaliza URL: www, utm y barra final", () => {
  assert.equal(
    normalizarUrl("https://www.JUXA.io/legal/?utm_source=x&utm_medium=y"),
    "https://juxa.io/legal",
  );
  assert.equal(normalizarUrl("file:///tmp/a"), null);
});

test("resultado con más autoridad tiende arriba a igualdad de señales", () => {
  const { resultados } = rankearResultados(
    [
      resultado({ titulo: "Bajo", url: "https://a.example/1", autoridad: 2 }),
      resultado({ titulo: "Alto", url: "https://b.example/1", autoridad: 9 }),
    ],
    "consulta tecnica",
  );
  assert.equal(resultados[0].url, "https://b.example/1");
});

test("asigna posición y score de ranking", () => {
  const { resultados } = rankearResultados([resultado()], "prueba");
  assert.equal(resultados[0].posicion, 1);
  assert.equal(typeof resultados[0].scoreRanking, "number");
});

test("marca oficiales JUXA y prioriza el sitio oficial sobre homónimos", () => {
  const { resultados } = rankearResultados(
    [
      resultado({
        titulo: "JUXA OS (homónimo)",
        url: "https://homonym.example/juxa-os",
        autoridad: 9,
        score: 10,
      }),
      resultado({ titulo: "JUXA OS", url: "https://juxa.io/os", autoridad: 1, score: 1 }),
    ],
    "JUXA OS",
  );
  assert.equal(resultados[0].url, "https://juxa.io/os");
  assert.equal(resultados[0].oficial, true);
  assert.equal(resultados[1].oficial, false);
});

test("demota escritura distinta cuando la consulta es latina", () => {
  const { resultados } = rankearResultados(
    [
      resultado({ titulo: "जुक्सा ओएस", url: "https://hi.example/a", autoridad: 3, score: 10 }),
      resultado({
        titulo: "JUXA OS en español",
        url: "https://es.example/a",
        autoridad: 3,
        score: 4,
      }),
    ],
    "JUXA OS",
  );
  assert.equal(resultados[0].url, "https://es.example/a");
  assert.equal(resultados[0].desajusteIdioma, false);
  assert.equal(resultados[1].desajusteIdioma, true);
});

test("no demota si la consulta comparte la escritura", () => {
  const { resultados } = rankearResultados(
    [resultado({ titulo: "जुक्सा ओएस", url: "https://hi.example/a", autoridad: 3, score: 5 })],
    "जुक्सा ओएस",
  );
  assert.equal(resultados[0].desajusteIdioma, false);
});
