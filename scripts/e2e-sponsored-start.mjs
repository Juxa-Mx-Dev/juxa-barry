import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-sponsored-${Date.now()}`;
mkdirSync(DIR, { recursive: true });
const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const app = await electron.launch({ executablePath: ELECTRON, args: [APP_DIR], cwd: APP_DIR, env });
let shell = null, start = null;
for (let i = 0; i < 40 && !shell; i++) { shell = app.windows().find((w) => w.url().includes("index.html")) || null; if (!shell) await wait(250); }
for (let i = 0; i < 40 && !start; i++) { start = app.windows().find((w) => w.url().includes("start.html")) || null; if (!start) await wait(250); }
await wait(1200);
const r = {};
// antes de activar
r.antes = await start.evaluate(async () => (window.barryStart?.publicidad ? await window.barryStart.publicidad() : null));
// abrir ajustes y activar opt-in
await shell.locator("#settings").click(); await wait(900);
r.tieneToggle = (await shell.locator("#settings-sponsored-newtab").count()) > 0;
await shell.evaluate(async () => { await window.barry?.settings?.setSponsoredNewTab?.(true); });
await wait(300);
r.despues = await start.evaluate(async () => (window.barryStart?.publicidad ? await window.barryStart.publicidad() : null));
const out = join(APP_DIR, "docs", "evidence", "sponsored-start-2026-12-07.json");
mkdirSync(join(APP_DIR, "docs", "evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
const ok = r.antes && r.antes.mostrar === false && r.tieneToggle && r.despues && r.despues.mostrar === true && r.despues.enabled === true;
console.log("SPONSORED_START:", ok ? "PASS" : "FAIL");
await app.close();
process.exit(ok ? 0 : 1);
