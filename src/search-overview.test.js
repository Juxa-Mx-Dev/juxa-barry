"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PENDIENTE_VERIFICACION,
  fuentesParaOverview,
  construirMensajesOverview,
  limpiarOverview,
  citasUsadas,
  esPendiente,
} = require("./search-overview");

function resultado(extra = {}) {
  return {
    titulo: "Nota",
    url: "https://example.com/nota",
    extracto: "Extracto de la nota.",
    ...extra,
  };
}

test("fuentes: ordena, numera y descarta URLs no http(s)", () => {
  const fuentes = fuentesParaOverview([
    resultado({ titulo: "Uno", url: "https://uno.example/a" }),
    resultado({ titulo: "Malo", url: "file:///tmp/a" }),
    resultado({ titulo: "Dos", url: "http://dos.example/b" }),
  ]);
  assert.equal(fuentes.length, 2);
  assert.equal(fuentes[0].titulo, "Uno");
  assert.equal(fuentes[0].url, "https://uno.example/a");
  assert.equal(fuentes[1].url, "http://dos.example/b");
});

test("fuentes: limita a 6 y usa el hostname si falta título", () => {
  const items = Array.from({ length: 9 }, (_, i) =>
    resultado({ titulo: "", url: `https://sitio${i}.example/pagina` }),
  );
  const fuentes = fuentesParaOverview(items);
  assert.equal(fuentes.length, 6);
  assert.equal(fuentes[0].titulo, "sitio0.example");
  assert.equal(fuentes[5].titulo, "sitio5.example");
});

test("fuentes: recorta título y extracto sin romper el texto", () => {
  const largo = "x".repeat(700);
  const [fuente] = fuentesParaOverview([resultado({ titulo: largo, extracto: largo })]);
  assert.ok(fuente.titulo.length <= 160);
  assert.ok(fuente.extracto.length <= 480);
  assert.ok(fuente.titulo.endsWith("…"));
});

test("prompt: incluye consulta, fuentes numeradas y regla de abstención", () => {
  const mensajes = construirMensajesOverview("precio del dólar hoy", [
    { titulo: "Banco", url: "https://banco.example/dolar", extracto: "12.50 MXN" },
  ]);
  assert.equal(mensajes.length, 2);
  assert.equal(mensajes[0].role, "system");
  assert.equal(mensajes[1].role, "user");
  assert.match(mensajes[0].content, /\[n\]/);
  assert.ok(mensajes[0].content.includes(PENDIENTE_VERIFICACION));
  assert.match(mensajes[1].content, /precio del dólar hoy/);
  assert.match(mensajes[1].content, /\[1\] Banco — https:\/\/banco\.example\/dolar/);
  assert.match(mensajes[1].content, /12\.50 MXN/);
});

test("citas: solo números válidos, únicos y en orden", () => {
  const texto = "A [1], B [2], C [2], D [9], E [0].";
  assert.deepEqual(citasUsadas(texto, 2), [1, 2]);
  assert.deepEqual(citasUsadas("Sin citas.", 3), []);
  assert.deepEqual(citasUsadas("[3] y [1]", 2), [1]);
});

test("limpieza: quita fences y espacios sin tocar citas", () => {
  assert.equal(limpiarOverview("  ```text\nHola [1]\n```  "), "Hola [1]");
  assert.equal(limpiarOverview("Texto sin fences"), "Texto sin fences");
  assert.equal(limpiarOverview(null), "");
});

test("abstención: solo el marcador exacto cuenta como pendiente", () => {
  assert.equal(esPendiente(PENDIENTE_VERIFICACION), true);
  assert.equal(esPendiente(`  ${PENDIENTE_VERIFICACION}  `), true);
  assert.equal(esPendiente(`No encontré. ${PENDIENTE_VERIFICACION}`), false);
  assert.equal(esPendiente("Respuesta con [1]"), false);
});

test("fuentes: omite escritura distinta y conserva la posición real", () => {
  const fuentes = fuentesParaOverview([
    resultado({ titulo: "Oficial", url: "https://juxa.io/os", posicion: 1 }),
    resultado({
      titulo: "जुक्सा ओएस",
      url: "https://hi.example/a",
      posicion: 2,
      desajusteIdioma: true,
    }),
    resultado({ titulo: "Latina", url: "https://es.example/a", posicion: 3 }),
  ]);
  assert.equal(fuentes.length, 2);
  assert.deepEqual(
    fuentes.map((f) => [f.titulo, f.posicion]),
    [
      ["Oficial", 1],
      ["Latina", 3],
    ],
  );
});

test("sin resultados no hay fuentes ni overview", () => {
  assert.deepEqual(fuentesParaOverview([]), []);
  assert.deepEqual(fuentesParaOverview(null), []);
});
