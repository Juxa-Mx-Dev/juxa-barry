import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-a11y-settings-${Date.now()}`;
mkdirSync(DIR, { recursive: true });
const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ executablePath: ELECTRON, args: [APP_DIR], cwd: APP_DIR, env });
let shell = null;
for (let i = 0; i < 40 && !shell; i++) {
  shell = app.windows().find((w) => w.url().includes("index.html")) || null;
  if (!shell) await wait(250);
}
await wait(1200);

const r = { shell: !!shell, errores: [] };
if (shell) {
  shell.on("pageerror", (e) => r.errores.push(String(e).slice(0, 120)));
  // performance: tiempo de abrir Ajustes
  const t0 = Date.now();
  await shell.locator("#settings").click();
  await shell.locator("#settings-modal").waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  await shell.locator("#settings-sync-codigo").waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  r.aperturaMs = Date.now() - t0;

  await shell.addScriptTag({ path: axePath });
  const axe = await shell.evaluate(async () => {
    const el = document.getElementById("settings-modal");
    const res = await window.axe.run(el, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
    return {
      violations: res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.map((n) => n.target.join(' ')), help: v.help })),
      incomplete: res.incomplete.length,
      passes: res.passes.length,
    };
  });
  r.axe = axe;
  await shell.screenshot({ path: join(APP_DIR, "docs", "evidence", "a11y-settings-sync-2026-12-07.png") });
}

const out = join(APP_DIR, "docs", "evidence", "a11y-settings-sync-2026-12-07.json");
mkdirSync(join(APP_DIR, "docs", "evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
const ok = r.shell && r.axe && r.axe.violations.length === 0 && (r.aperturaMs || 9999) < 1500;
console.log("A11Y_SETTINGS:", ok ? "PASS" : "FAIL");
await app.close();
process.exit(ok ? 0 : 1);
