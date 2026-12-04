"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const {
  UpdateManager,
  normalizarFeed,
  feedDesdeEnv,
  notificacionParaTransicion,
  claveNotificacion,
  INTERVALO_CHEQUEO_MS,
} = require("./update-manager");

class FakeUpdater extends EventEmitter {
  constructor({ falla = false } = {}) {
    super();
    this.falla = falla;
    this.autoDownload = true;
    this.autoInstallOnAppQuit = true;
    this.feed = null;
    this.checks = 0;
    this.downloads = 0;
    this.installs = 0;
  }

  setFeedURL(config) {
    this.feed = config;
  }

  async checkForUpdates() {
    this.checks += 1;
    this.emit("checking-for-update");
    if (this.falla) throw new Error("feed caído");
    this.emit("update-available", { version: "1.2.3" });
  }

  async downloadUpdate() {
    this.downloads += 1;
    this.emit("download-progress", { percent: 42 });
    this.emit("update-downloaded", { version: "1.2.3" });
  }

  quitAndInstall() {
    this.installs += 1;
  }
}

test("normaliza solo feeds http(s) propios y sin credenciales", () => {
  assert.equal(normalizarFeed("https://updates.juxa.io/barry/"), "https://updates.juxa.io/barry");
  assert.equal(normalizarFeed("http://localhost:8787/feed"), "http://localhost:8787/feed");
  assert.equal(normalizarFeed(""), null);
  assert.equal(normalizarFeed("ftp://updates.juxa.io"), null);
  assert.equal(normalizarFeed("http://updates.juxa.io"), null);
  assert.equal(normalizarFeed("https://user:pass@updates.juxa.io"), null);
  assert.equal(normalizarFeed("no-es-url"), null);
  assert.equal(feedDesdeEnv({ BARRY_UPDATE_FEED: "https://updates.juxa.io" }), "https://updates.juxa.io");
});

test("sin BARRY_UPDATE_FEED queda deshabilitado y no toca el updater", async () => {
  const actualizador = new FakeUpdater();
  const manager = new UpdateManager({ autoUpdater: actualizador, appIsPackaged: true });
  assert.deepEqual(
    {
      enabled: manager.status().enabled,
      state: manager.status().state,
    },
    { enabled: false, state: "disabled" },
  );
  assert.equal(actualizador.feed, null);
  assert.equal(actualizador.autoDownload, true);
  await manager.check();
  assert.equal(actualizador.checks, 0);
  assert.equal(manager.scheduleAutoCheck(), false);
});

test("con feed usa provider generic, avisa y no descarga en la comprobación", async () => {
  const actualizador = new FakeUpdater();
  const estados = [];
  const manager = new UpdateManager({
    feed: "https://updates.juxa.io/barry",
    autoUpdater: actualizador,
    onStatus: (estado) => estados.push(estado.state),
  });
  assert.deepEqual(actualizador.feed, {
    provider: "generic",
    url: "https://updates.juxa.io/barry",
  });
  assert.equal(actualizador.autoDownload, false);
  assert.equal(actualizador.autoInstallOnAppQuit, false);

  const comprobado = await manager.check();
  assert.equal(comprobado.state, "available");
  assert.equal(comprobado.version, "1.2.3");
  assert.equal(actualizador.checks, 1);
  assert.equal(actualizador.downloads, 0);
  assert.ok(estados.includes("available"));
  assert.equal(estados.at(-1), "available");

  const descargado = await manager.download();
  assert.equal(descargado.state, "downloaded");
  assert.equal(actualizador.downloads, 1);
  assert.equal(manager.install(), true);
  assert.equal(actualizador.installs, 1);
});

test("un error del feed queda como estado honesto", async () => {
  const actualizador = new FakeUpdater({ falla: true });
  const manager = new UpdateManager({
    feed: "https://updates.juxa.io/barry",
    autoUpdater: actualizador,
  });
  const estado = await manager.check();
  assert.equal(estado.state, "error");
  assert.match(estado.error, /feed caído/);
});

test("la comprobación automática solo aplica a la app empaquetada", () => {
  const manager = new UpdateManager({
    feed: "https://updates.juxa.io/barry",
    autoUpdater: new FakeUpdater(),
    appIsPackaged: false,
    delayMs: 1,
  });
  assert.equal(manager.scheduleAutoCheck(), false);
  manager.stop();
});

test("decide notificación nativa solo para disponible y lista; sin feed nunca", () => {
  const base = { enabled: true, state: "checking", version: null };
  assert.equal(notificacionParaTransicion(base, { ...base, state: "idle" }), null);
  assert.equal(notificacionParaTransicion(base, { ...base, state: "not-available" }), null);
  assert.equal(notificacionParaTransicion(base, { ...base, state: "error", error: "x" }), null);

  const disponible = notificacionParaTransicion(base, {
    ...base,
    state: "available",
    version: "1.2.3",
  });
  assert.equal(disponible.kind, "available");
  assert.equal(disponible.title, "Actualización disponible");
  assert.match(disponible.body, /1\.2\.3/);
  assert.equal(claveNotificacion(disponible), "available:1.2.3");

  // Volver a ver la misma versión no vuelve a notificar.
  assert.equal(
    notificacionParaTransicion(
      { ...base, state: "available", version: "1.2.3" },
      { ...base, state: "available", version: "1.2.3" },
    ),
    null,
  );

  const lista = notificacionParaTransicion(
    { ...base, state: "downloading", version: "1.2.3" },
    { ...base, state: "downloaded", version: "1.2.3" },
  );
  assert.equal(lista.kind, "ready");
  assert.equal(lista.title, "Actualización lista; reiniciar");
  assert.match(lista.body, /reiniciar e instalar/);
  assert.equal(claveNotificacion(lista), "ready:1.2.3");

  // Sin feed habilitado no hay aviso aunque el estado diga "available".
  assert.equal(
    notificacionParaTransicion(
      { ...base, enabled: false, state: "disabled" },
      { ...base, enabled: false, state: "available", version: "2.0.0" },
    ),
    null,
  );
});

test("sin feed no notifica aunque el updater emita eventos", async () => {
  const actualizador = new FakeUpdater();
  const avisos = [];
  const manager = new UpdateManager({
    autoUpdater: actualizador,
    appIsPackaged: true,
    onNotify: (aviso) => avisos.push(aviso),
  });
  actualizador.emit("update-available", { version: "9.9.9" });
  actualizador.emit("update-downloaded", { version: "9.9.9" });
  await manager.check();
  assert.equal(avisos.length, 0);
  assert.equal(manager.status().state, "disabled");
});

test("no repite la notificación de la misma versión entre chequeos", async () => {
  const actualizador = new FakeUpdater();
  const avisos = [];
  const manager = new UpdateManager({
    feed: "https://updates.juxa.io/barry",
    autoUpdater: actualizador,
    onNotify: (aviso) => avisos.push(aviso),
  });
  await manager.check();
  await manager.check();
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].kind, "available");

  actualizador.emit("update-downloaded", { version: "1.2.3" });
  assert.equal(avisos.length, 2);
  assert.equal(avisos[1].kind, "ready");

  // Otro chequeo vuelve a ver la misma versión: no repite ni "available" ni "ready".
  await manager.check();
  assert.equal(manager.status().state, "downloaded");
  assert.equal(avisos.length, 2);
});

test("chequeo al arrancar y cada intervalo, sin descargar ni instalar", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const actualizador = new FakeUpdater();
  const manager = new UpdateManager({
    feed: "https://updates.juxa.io/barry",
    autoUpdater: actualizador,
    appIsPackaged: true,
    delayMs: 10,
    intervalMs: INTERVALO_CHEQUEO_MS,
  });
  assert.equal(manager.scheduleAutoCheck(), true);

  t.mock.timers.tick(10);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(actualizador.checks, 1);

  t.mock.timers.tick(INTERVALO_CHEQUEO_MS);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(actualizador.checks, 2);

  assert.equal(actualizador.downloads, 0);
  assert.equal(actualizador.installs, 0);

  manager.stop();
  t.mock.timers.tick(INTERVALO_CHEQUEO_MS * 3);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(actualizador.checks, 2);
});
