"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { extraerArticulo, sanearHtml, plantillaLector, aTextoPlano } = require("./reader-mode");

const HTML = `<!doctype html><html><head>
<title>Un artículo de prueba</title>
<meta name="author" content="Ana Torres">
<style>.ad{display:none}</style>
<script>window.bad = true;</script>
</head><body>
<nav>Inicio · Nosotros</nav>
<header><h1>Un artículo de prueba</h1><p class="byline">Por Ana Torres</p></header>
<article>
<p>Primer párrafo con <strong>negritas</strong> y un <a href="https://juxa.io" onclick="steal()">enlace</a>.</p>
<p>Segundo párrafo.</p>
<blockquote>Una cita relevante.</blockquote>
<img src="https://juxa.io/foto.png" alt="Foto" onerror="bad()">
</article>
<aside>Publicidad</aside>
<footer>© 2026</footer>
</body></html>`;

test("extrae título y autor", () => {
  const a = extraerArticulo(HTML, { url: "https://juxa.io/post" });
  assert.equal(a.titulo, "Un artículo de prueba");
  assert.equal(a.autor, "Ana Torres");
  assert.equal(a.host, "juxa.io");
});

test("el contenido sanea scripts, eventos y javascript:", () => {
  const a = extraerArticulo(HTML, { url: "https://juxa.io/post" });
  assert.ok(!a.html.includes("<script"), "no debe quedar script");
  assert.ok(!a.html.includes("onclick"), "no debe quedar onclick");
  assert.ok(!a.html.includes("onerror"), "no debe quedar onerror");
  assert.ok(!a.html.includes("javascript:"), "no debe quedar javascript:");
  assert.ok(a.html.includes("Primer párrafo"), "conserva el contenido");
});

test("sanearHtml elimina eventos y javascript:", () => {
  const limpio = sanearHtml('<p onclick="x()">Hola <a href="javascript:alert(1)">link</a></p>');
  assert.ok(!limpio.includes("onclick"));
  assert.ok(!limpio.includes("javascript:"));
});

test("aTextoPlano quita etiquetas y normaliza espacios", () => {
  assert.equal(aTextoPlano("<p>Hola   <b>mundo</b></p>\n\n<p>Adiós</p>"), "Hola mundo\n\nAdiós");
});

test("plantillaLector escapa HTML y muestra metadatos", () => {
  const doc = plantillaLector({ titulo: "T & <X>", autor: "Ana", host: "juxa.io", html: "<p>Contenido</p>" });
  assert.ok(doc.includes("T &amp; &lt;X&gt;"), "escapa título");
  assert.ok(doc.includes("Ana · juxa.io"));
  assert.ok(doc.includes("<p>Contenido</p>"));
});
