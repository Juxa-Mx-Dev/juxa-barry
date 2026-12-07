import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-mw-persist-${Date.now()}`;
mkdirSync(DIR, { recursive: true });

const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sesionPath = () => join(DIR, "session-restore.json");

function leerSesion() {
  if (!existsSync(sesionPath())) return null;
  return JSON.parse(readFileSync(sesionPath(), "utf8"));
}

async function lanzar() {
  const app = await electron.launch({
    executablePath: ELECTRON,
    args: [APP_DIR],
    cwd: APP_DIR,
    env,
  });
  return app;
}

async function shellPrincipal(app) {
  // Espera a que exista al menos un shell (index.html).
  for (let i = 0; i < 40; i++) {
    const shells = app.windows().filter((w) => w.url().includes("index.html"));
    if (shells.length) return shells[0];
    await wait(250);
  }
  throw new Error("no shell");
}

async function nuevaVentana(app) {
  const ok = await app.evaluate(({ Menu }) => {
    const menu = Menu.getApplicationMenu();
    if (!menu) return false;
    const buscar = (items) => {
      for (const item of items) {
        if (item.label === "Nueva ventana" && !item.submenu) { item.click(); return true; }
        if (item.submenu && buscar(item.submenu.items)) return true;
      }
      return false;
    };
    return buscar(menu.items);
  });
  return ok;
}

async function navegar(shell, destino) {
  await shell.locator("#url").fill(destino);
  await shell.locator("#url").press("Enter");
  await wait(2500);
}

// ── Fase 1: crear 2 ventanas y navegarlas ────────────────────────────────
const app1 = await lanzar();
const shell1 = await shellPrincipal(app1);
await navegar(shell1, "example.com");

const okNueva = await nuevaVentana(app1);
let shell2 = null;
for (let i = 0; i < 40 && !shell2; i++) {
  const shells = app1.windows().filter((w) => w.url().includes("index.html"));
  shell2 = shells.find((w) => w !== shell1) || null;
  if (!shell2) await wait(250);
}
await navegar(shell2, "example.org");
await wait(500);

const urlsAntesQuit = app1.windows().map((w) => w.url()).sort();
const sesionAntesQuit = leerSesion();

await app1.close();
await wait(800);
const sesionDespuesQuit = leerSesion();

// ── Fase 2: relanzar y verificar restauración ────────────────────────────
const app2 = await lanzar();
await wait(3500);
const urlsRelanzado = app2.windows().map((w) => w.url()).sort();
const shellsRelanzado = app2.windows().filter((w) => w.url().includes("index.html"));
await app2.close();

const resultado = {
  date: "2026-12-07",
  okNueva,
  sesionAntesQuit,
  sesionDespuesQuit,
  ventanasEnSesion: sesionDespuesQuit?.windows?.length ?? null,
  urlsAntesQuit,
  urlsRelanzado,
  shellsRelanzado: shellsRelanzado.length,
};

const out = join(APP_DIR, "docs", "evidence", "multiwindow-persist-2026-12-07.json");
mkdirSync(join(APP_DIR, "docs", "evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(resultado, null, 2));

console.log(JSON.stringify(resultado, null, 2));
console.log("EVIDENCE:", out);
console.log("DIR:", DIR);
