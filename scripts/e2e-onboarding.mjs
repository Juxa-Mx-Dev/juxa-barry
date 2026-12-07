import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-onboard-e2e-${Date.now()}`;
mkdirSync(DIR, { recursive: true });

const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function lanzar() {
  return electron.launch({ executablePath: ELECTRON, args: [APP_DIR], cwd: APP_DIR, env });
}

const app1 = await lanzar();
let onboard = null;
for (let i = 0; i < 40 && !onboard; i++) {
  onboard = app1.windows().find((w) => w.url().includes("onboarding.html")) || null;
  if (!onboard) await wait(250);
}
await wait(1000);

const r = { onboardingEnPrimerArranque: !!onboard };
if (onboard) {
  r.paso1Titulo = await onboard.locator(".step.active h1").textContent();
  await onboard.locator("#start").click();
  await wait(300);
  r.motores = await onboard.locator("#engines .engine").count();
  // elegir DuckDuckGo (2º no; índice 3)
  await onboard.locator('#engines .engine[data-id="duckduckgo"]').click();
  await wait(200);
  await onboard.locator("#next").click();
  await wait(300);
  r.paso3Titulo = await onboard.locator(".step.active h1").textContent();
  await onboard.locator("#done").click();
  await wait(800);
  r.onboardingCerrado = !app1.windows().some((w) => w.url().includes("onboarding.html"));
}
await app1.close();
await wait(500);

const settingsPath = join(DIR, "settings-principal.json");
r.settingsFile = existsSync(settingsPath);
if (r.settingsFile) {
  const s = JSON.parse(readFileSync(settingsPath, "utf8"));
  r.onboardingDone = s.onboardingDone;
  r.searchEngine = s.searchEngine;
}

// Segundo arranque: no debe mostrar onboarding.
const app2 = await lanzar();
await wait(2500);
r.onboardingSegundoArranque = app2.windows().some((w) => w.url().includes("onboarding.html"));
await app2.close();

const out = join(APP_DIR, "docs", "evidence", "onboarding-2026-12-07.json");
writeFileSync(out, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
console.log("EVIDENCE:", out);
