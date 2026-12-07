"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cssDarkForzado } = require("./dark-mode-sites");

test("cssDarkForzado invierte html y re-invierte media", () => {
  const css = cssDarkForzado();
  assert.match(css, /html \{ filter: invert\(1\)/);
  assert.match(css, /img, video, picture, canvas, svg/);
  // Re-inversión de imágenes = doble hue-rotate 180.
  assert.ok(css.includes("hue-rotate(180deg)"));
});
