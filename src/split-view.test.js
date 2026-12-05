"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { boundsSplitDoble } = require("./split-view");

test("boundsSplitDoble divide a la mitad sin solapar", () => {
  const { izquierda, derecha } = boundsSplitDoble({ x: 0, y: 100, width: 1000, height: 500 });
  assert.deepEqual(izquierda, { x: 0, y: 100, width: 500, height: 500 });
  assert.deepEqual(derecha, { x: 500, y: 100, width: 500, height: 500 });
});

test("boundsSplitDoble cubre todo el ancho (par/impar)", () => {
  const { izquierda, derecha } = boundsSplitDoble({ x: 10, y: 0, width: 1001, height: 400 });
  assert.equal(izquierda.width + derecha.width, 1001);
  assert.equal(izquierda.x, 10);
  assert.equal(derecha.x, 10 + izquierda.width);
});

test("boundsSplitDoble tolera base vacía", () => {
  const { izquierda, derecha } = boundsSplitDoble(null);
  assert.equal(izquierda.width, 0);
  assert.equal(derecha.width, 0);
});
