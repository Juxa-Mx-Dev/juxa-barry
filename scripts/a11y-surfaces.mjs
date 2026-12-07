import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");

const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-a11y-${Date.now()}`;
mkdirSync(DIR, { recursive: true });

const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const REGLAS = { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] };

async function auditar(page, nombre) {
  await wait(700);
  await page.addScriptTag({ path: axePath });
  const r = await page.evaluate(async (opts) => {
    const res = await window.axe.run(document, opts);
    return {
      violations: res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
      incomplete: res.incomplete.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
      passes: res.passes.length,
    };
  }, REGLAS);
  return { nombre, url: page.url(), ...r };
}

const app = await electron.launch({ executablePath: ELECTRON, args: [APP_DIR], cwd: APP_DIR, env });
const resumen = [];

// 1) Onboarding (primer arranque lo muestra).
let onboard = null;
for (let i = 0; i < 40 && !onboard; i++) {
  onboard = app.windows().find((w) => w.url().includes("onboarding.html")) || null;
  if (!onboard) await wait(250);
}
if (onboard) resumen.push(await auditar(onboard, "onboarding"));

// 2) Abrir marketplace desde el menú.
await app.evaluate(({ Menu }) => {
  const menu = Menu.getApplicationMenu();
  const buscar = (items) => {
    for (const item of items) {
      if (item.label && /Marketplace de extensiones/i.test(item.label) && !item.submenu) { item.click(); return true; }
      if (item.submenu && buscar(item.submenu.items)) return true;
    }
    return false;
  };
  return buscar(menu.items);
});
let mp = null;
for (let i = 0; i < 40 && !mp; i++) {
  mp = app.windows().find((w) => w.url().includes("marketplace.html")) || null;
  if (!mp) await wait(250);
}
if (mp) {
  await wait(1200); // deja cargar el data del marketplace (galería bundled)
  resumen.push(await auditar(mp, "marketplace"));
}

// 3) Start page (pestaña de nueva pestaña del shell).
const start = app.windows().find((w) => w.url().includes("start.html"));
if (start) resumen.push(await auditar(start, "start"));

const out = join(APP_DIR, "docs", "evidence", "axe-surfaces-2026-12-07.json");
mkdirSync(join(APP_DIR, "docs", "evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(resumen, null, 2));

const fallo = resumen.some((r) => r.violations.length > 0);
console.log(JSON.stringify(resumen, null, 2));
console.log("AXE_RESULT:", fallo ? "FAIL" : "PASS");
console.log("EVIDENCE:", out);

await app.close();
process.exit(fallo ? 1 : 0);
