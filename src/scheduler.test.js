"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SchedulerStore, MAX_TAREAS } = require("./scheduler");

function archivo() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "barry-sched-")), "scheduler.json");
}

function contadorIds() {
  let n = 0;
  return () => `sched_test_${++n}`;
}

test("agrega tareas declarativas y valida tipo, payload y fecha", () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const tarea = store.add({
    type: "open_url",
    label: "Abrir JUXA",
    payload: { url: "https://juxa.io" },
    runAt: Date.now() + 60_000,
  });
  assert.equal(tarea.status, "pending");
  assert.equal(tarea.payload.url, "https://juxa.io/");
  assert.equal(store.list().length, 1);

  assert.throws(() => store.add({ type: "shell", payload: { command: "rm -rf" }, runAt: Date.now() }), /tipo_invalido/);
  assert.throws(() => store.add({ type: "open_url", payload: { url: "file:///etc/passwd" }, runAt: Date.now() }), /payload_invalido/);
  assert.throws(() => store.add({ type: "search", payload: { query: "" }, runAt: Date.now() }), /payload_invalido/);
  assert.throws(() => store.add({ type: "notify", payload: { message: "hola" }, runAt: "no-fecha" }), /fecha_invalida/);
});

test("persiste y recarga; una tarea interrumpida vuelve a pendiente", () => {
  const file = archivo();
  const store = new SchedulerStore(file, { idFactory: contadorIds() });
  const futura = Date.now() + 120_000;
  store.add({ type: "notify", payload: { message: "recordar" }, runAt: futura });
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  data.tasks[0].status = "running";
  fs.writeFileSync(file, JSON.stringify(data));

  const recargado = new SchedulerStore(file, { idFactory: contadorIds() });
  assert.equal(recargado.list()[0].status, "pending");
  assert.equal(recargado.list()[0].payload.message, "recordar");
});

test("processDue ejecuta en orden y marca completadas", async () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const ahora = 1_000_000;
  store.add({ type: "open_url", payload: { url: "https://juxa.io" }, runAt: ahora - 10_000 });
  store.add({ type: "search", payload: { query: "barry" }, runAt: ahora - 5_000 });
  store.add({ type: "notify", payload: { message: "futuro" }, runAt: ahora + 60_000 });

  const ejecutadas = [];
  const resultado = await store.processDue(ahora, async (tarea) => {
    ejecutadas.push(tarea.type);
  });
  assert.equal(resultado.omitido, false);
  assert.deepEqual(ejecutadas, ["open_url", "search"]);
  assert.equal(store.due(ahora).length, 0);
  assert.deepEqual(
    store.list().map((t) => [t.type, t.status]),
    [["open_url", "done"], ["search", "done"], ["notify", "pending"]],
  );
});

test("un fallo del executor queda registrado y no reintenta solo", async () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const ahora = 2_000_000;
  store.add({ type: "notify", payload: { message: "falla" }, runAt: ahora });
  const resultado = await store.processDue(ahora, async () => {
    throw new Error("sin ventana");
  });
  assert.equal(resultado.resultados[0].ok, false);
  assert.equal(resultado.resultados[0].error, "sin ventana");
  const tarea = store.list()[0];
  assert.equal(tarea.status, "failed");
  assert.match(tarea.lastError, /sin ventana/);
});

test("la repetición se reprograma y sigue pendiente", async () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const ahora = 3_000_000;
  store.add({
    type: "notify",
    payload: { message: "cada 5 min" },
    runAt: ahora - 1,
    repeatMinutes: 5,
  });
  await store.processDue(ahora, async () => {});
  const tarea = store.list()[0];
  assert.equal(tarea.status, "pending");
  assert.ok(tarea.runAt > ahora);
  assert.equal(tarea.repeatMinutes, 5);
});

test("cancelar solo afecta tareas pendientes", async () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const tarea = store.add({ type: "notify", payload: { message: "x" }, runAt: Date.now() + 60_000 });
  assert.equal(store.cancel(tarea.id), true);
  assert.equal(store.cancel(tarea.id), false);
  assert.equal(store.list()[0].status, "cancelled");
});

test("no procesa dos ticks concurrentes", async () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const ahora = 4_000_000;
  store.add({ type: "notify", payload: { message: "lenta" }, runAt: ahora });
  let resolver;
  const lenta = new Promise((resolve) => {
    resolver = resolve;
  });
  const primero = store.processDue(ahora, () => lenta);
  const segundo = await store.processDue(ahora, async () => {
    throw new Error("no debe ejecutarse");
  });
  assert.equal(segundo.omitido, true);
  resolver();
  await primero;
});

test("la cola se acota eliminando terminadas y nunca aceptando código", () => {
  const store = new SchedulerStore(archivo(), { idFactory: contadorIds() });
  const ahora = Date.now();
  for (let i = 0; i < MAX_TAREAS; i += 1) {
    store.add({ type: "notify", payload: { message: `t${i}` }, runAt: ahora + i + 1 });
  }
  store.tasks[0].status = "done";
  store.tasks[1].status = "cancelled";
  const nueva = store.add({ type: "notify", payload: { message: "nueva" }, runAt: ahora + 10_000 });
  assert.equal(store.tasks.length, MAX_TAREAS);
  assert.equal(store.tasks.some((t) => t.id === nueva.id), true);
  assert.equal(store.tasks.some((t) => t.payload.command !== undefined), false);
});
