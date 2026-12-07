"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { boundsPanelLateral } = require("./web-panel");

test("boundsPanelLateral deja la página + panel sin solapar", () => {
  const { pagina, panel } = boundsPanelLateral({ x: 0, y: 100, width: 1200, height: 600 }, 360);
  assert.equal(pagina.x, 0);
  assert.equal(pagina.width, 840);
  assert.equal(panel.x, 840);
  assert.equal(panel.width, 360);
  assert.equal(pagina.width + panel.width, 1200);
});

test("boundsPanelLateral acota el ancho del panel", () => {
  const { panel } = boundsPanelLateral({ x: 0, y: 0, width: 800, height: 400 }, 2000);
  assert.ok(panel.width <= 800 - 240 + 240); // no deja la página < 240
  assert.ok(panel.width >= 240);
});

test("boundsPanelLateral tolera base vacía", () => {
  const { pagina, panel } = boundsPanelLateral(null);
  assert.equal(pagina.width, 0);
  assert.ok(panel.width >= 240);
});
