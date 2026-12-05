"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { esCandidatoHibernacion, candidatosHibernacion } = require("./tab-hibernation");

const HORA = 60 * 60 * 1000;

test("no hiberna la activa, fijada, privada ni reproduciendo", () => {
  const ahora = 10 * HORA;
  const viejo = ahora - 2 * HORA;
  assert.equal(esCandidatoHibernacion({ activa: true, ultimaActividad: viejo }, ahora), false);
  assert.equal(esCandidatoHibernacion({ pinned: true, ultimaActividad: viejo }, ahora), false);
  assert.equal(esCandidatoHibernacion({ privada: true, ultimaActividad: viejo }, ahora), false);
  assert.equal(esCandidatoHibernacion({ reproduciendoMedia: true, ultimaActividad: viejo }, ahora), false);
});

test("hiberna pestaña inactiva > umbral", () => {
  const ahora = 10 * HORA;
  assert.equal(esCandidatoHibernacion({ ultimaActividad: ahora - 31 * 60 * 1000 }, ahora), true);
  assert.equal(esCandidatoHibernacion({ ultimaActividad: ahora - 10 * 60 * 1000 }, ahora), false);
});

test("candidatosHibernacion filtra el lote", () => {
  const ahora = 10 * HORA;
  const tabs = [
    { id: "1", ultimaActividad: ahora - 2 * HORA },
    { id: "2", activa: true, ultimaActividad: ahora - 2 * HORA },
    { id: "3", ultimaActividad: ahora - 1 * 60 * 1000 },
  ];
  assert.deepEqual(candidatosHibernacion(tabs, ahora).map((t) => t.id), ["1"]);
});
