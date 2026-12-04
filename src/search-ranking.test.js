"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clasificarIntencion, normalizarUrl, rankearResultados, sitioOficialDeConsulta } = require("./search-ranking");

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

test("normaliza el contrato BFF {results:[{title,url,content,date,authority}]}", () => {
  const { resultados } = rankearResultados(
    [{
      title: "SCJN",
      url: "https://www.scjn.gob.mx/",
      content: "Sitio oficial de la Suprema Corte",
      date: "2026-01-01T00:00:00.000Z",
      authority: 9,
      score: 1,
    }],
    "scjn",
  );
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].titulo, "SCJN");
  assert.equal(resultados[0].extracto, "Sitio oficial de la Suprema Corte");
  assert.equal(resultados[0].sitio, "scjn.gob.mx");
  assert.equal(resultados[0].fecha, "2026-01-01T00:00:00.000Z");
  assert.equal(resultados[0].autoridad, 9);
  assert.equal(resultados[0].posicion, 1);
});

test("SCJN no es secuestrada por tickers y su sitio oficial sube", () => {
  const { oficial, resultados } = rankearResultados(
    [
      { title: "SCJN vs. APRJ", url: "https://portfolioslab.com/tools/stock-comparison/SCJN/APRJ", content: "ticker", score: 9 },
      { title: "SCJN", url: "https://www.scjn.gob.mx/", content: "Sitio oficial", score: 1 },
      { title: "SCJN noticias", url: "https://www.excelsior.com.mx/temas/scjn/3", content: "noticias", score: 1 },
    ],
    "scjn",
  );
  assert.ok(oficial, "debe resolver sitio oficial");
  assert.equal(resultados.some((r) => r.url.includes("portfolioslab")), false);
  assert.equal(resultados[0].url, "https://scjn.gob.mx/");
  assert.equal(resultados[0].oficial, true);
});

const goldenOficial = require("./ranking-golden.json");

test("golden set app: 60 consultas resuelven su sitio oficial exacto", () => {
  assert.equal(goldenOficial.queries.length, 60);
  for (const caso of goldenOficial.queries) {
    const oficial = sitioOficialDeConsulta(caso.query);
    assert.ok(oficial, `sin entidad oficial para ${caso.query}`);
    assert.equal(oficial.url, caso.expectedUrl, `url oficial distinta para ${caso.query}`);
  }
});

test("golden set app: oficial primero, ticker fuera y diversidad por dominio", () => {
  const ticker = /(^|\.)(portfolioslab|investing|marketwatch|bloomberg|finance\.yahoo|stockanalysis|tipranks|nasdaq|nyse|barchart|morningstar|wsj|cnbc)\./i;
  for (const caso of goldenOficial.queries) {
    const url = caso.expectedUrl;
    const base = url.replace(/\/+$/, "");
    const rank = rankearResultados([
      { title: `Ticker ${caso.id}`, url: "https://portfolioslab.com/tools/stock-comparison/SCJN", content: "ticker", score: 1 },
      { title: `Oficial ${caso.id}`, url, content: "sitio oficial", score: 1 },
      { title: `Otra ${caso.id}`, url: `https://example.com/${caso.id}`, content: "otra", score: 1 },
      { title: `Duplicado ${caso.id}`, url: `${base}/duplicado`, content: "duplicado", score: 1 },
      { title: `Tercero ${caso.id}`, url: `${base}/tercero`, content: "tercero", score: 1 },
    ], caso.query);
    const urls = rank.resultados.map((r) => r.url);
    assert.ok(rank.oficial, `sin tarjeta oficial para ${caso.query}`);
    assert.equal(urls.some((u) => ticker.test(new URL(u).hostname)), false, `ticker en ${caso.query}`);
    assert.equal(new Set(urls).size, urls.length, `url duplicada en ${caso.query}`);
    assert.ok(urls.filter((u) => new URL(u).hostname === new URL(url).hostname).length <= 2, `diversidad en ${caso.query}`);
    assert.equal(urls[0], normalizarUrl(url), `oficial no primero en ${caso.query}`);
  }
});
