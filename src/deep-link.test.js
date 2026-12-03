"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { destinoDeepLink } = require("./deep-link");

test("juxa://open abre una URL http(s)", () => {
  assert.deepEqual(destinoDeepLink("juxa://open?url=https%3A%2F%2Fjuxa.io%2Flei"), {
    action: "open",
    url: "https://juxa.io/lei",
  });
});

test("juxa://open acepta la URL en la ruta", () => {
  assert.deepEqual(destinoDeepLink("juxa://open/https%3A%2F%2Fjuxa.io%2Fdocs"), {
    action: "open",
    url: "https://juxa.io/docs",
  });
});

test("juxa://search devuelve la consulta acotada", () => {
  const ruta = destinoDeepLink("juxa://search?q=contrato%20de%20arrendamiento");
  assert.equal(ruta.action, "search");
  assert.equal(ruta.query, "contrato de arrendamiento");
});

test("rechaza esquemas peligrosos y deep links desconocidos", () => {
  assert.equal(destinoDeepLink("juxa://open?url=javascript%3Aalert(1)"), null);
  assert.equal(destinoDeepLink("juxa://open?url=file%3A%2F%2F%2Fetc%2Fpasswd"), null);
  assert.equal(destinoDeepLink("juxa://nada"), null);
  assert.equal(destinoDeepLink("https://juxa.io"), null);
  assert.equal(destinoDeepLink("no-es-url"), null);
});

test("juxa://search sin consulta no navega", () => {
  assert.equal(destinoDeepLink("juxa://search?q="), null);
});
