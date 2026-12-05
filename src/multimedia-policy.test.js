"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { permiteDescargaVideo, formatoSubtitulo } = require("./multimedia-policy");

test("no descarga DRM ni de otro origen", () => {
  assert.equal(permiteDescargaVideo({ mismoOrigen: true, drm: false }), true);
  assert.equal(permiteDescargaVideo({ mismoOrigen: true, drm: true }), false);
  assert.equal(permiteDescargaVideo({ mismoOrigen: false, drm: false }), false);
  assert.equal(permiteDescargaVideo(null), false);
});

test("formatoSubtitulo acepta vtt/srt", () => {
  assert.equal(formatoSubtitulo("vtt"), "vtt");
  assert.equal(formatoSubtitulo(".srt"), "srt");
  assert.equal(formatoSubtitulo("ass"), null);
});
