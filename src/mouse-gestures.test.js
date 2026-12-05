"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { gestoDePuntos, accionDeGesto, accionDePuntos, direccionDominante } = require("./mouse-gestures");

test("direccionDominante detecta eje dominante", () => {
  assert.equal(direccionDominante(100, 5, 20), "R");
  assert.equal(direccionDominante(-100, 5, 20), "L");
  assert.equal(direccionDominante(5, 100, 20), "D");
  assert.equal(direccionDominante(5, -100, 20), "U");
  assert.equal(direccionDominante(2, 2, 20), null);
});

test("gestoDePuntos colapsa trazo recto", () => {
  const puntos = [{ x: 0, y: 0 }, { x: 40, y: 2 }, { x: 90, y: 3 }];
  assert.equal(gestoDePuntos(puntos), "R");
});

test("gestoDePuntos detecta codo (L-shape)", () => {
  const puntos = [
    { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 },
    { x: 100, y: 50 }, { x: 100, y: 100 },
  ];
  assert.equal(gestoDePuntos(puntos), "RD");
});

test("accionDeGesto mapea direcciones a acciones", () => {
  assert.equal(accionDeGesto("L"), "atras");
  assert.equal(accionDeGesto("R"), "adelante");
  assert.equal(accionDeGesto("D"), "nueva-pestana");
  assert.equal(accionDeGesto("U"), "recargar");
  assert.equal(accionDeGesto("DR"), "cerrar-pestana");
  assert.equal(accionDeGesto("??"), null);
});

test("accionDePuntos integra trazo + acción", () => {
  assert.equal(accionDePuntos([{ x: 0, y: 0 }, { x: 80, y: 0 }]), "adelante");
  assert.equal(accionDePuntos([{ x: 80, y: 0 }, { x: 0, y: 0 }]), "atras");
  assert.equal(accionDePuntos([{ x: 0, y: 0 }]), null);
});
