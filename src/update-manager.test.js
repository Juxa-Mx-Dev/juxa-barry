"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const {
  UpdateManager,
  normalizarFeed,
  feedDesdeEnv,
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
