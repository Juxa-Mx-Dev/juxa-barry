import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-ext-e2e-${Date.now()}`;
mkdirSync(DIR, { recursive: true });

const env = { ...process.env, BARRY_USER_DATA_DIR: DIR };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ executablePath: ELECTRON, args: [APP_DIR], cwd: APP_DIR, env });
await wait(3000);

// Abrir marketplace desde el menú de aplicación.
const abierto = await app.evaluate(({ Menu }) => {
  const menu = Menu.getApplicationMenu();
  if (!menu) return false;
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
await wait(1200);

const resultado = { abierto, marketplaceAbierto: !!mp };
if (mp) {
  const errores = [];
  mp.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  const dataCrudo = await mp.evaluate(async () => {
    try { return await window.juxyMarket.data(); } catch (e) { return { __err: String(e) }; }
  });
  resultado.dataReady = dataCrudo?.ready;
  resultado.dataBundled = Array.isArray(dataCrudo?.bundled) ? dataCrudo.bundled.length : null;
  resultado.dataErr = dataCrudo?.error || dataCrudo?.__err || null;
  resultado.errores = errores.slice(0, 5);
  resultado.bundledCount = await mp.locator("#mp-bundled .mp-card").count();
  resultado.bundledTitles = await mp.locator("#mp-bundled .mp-card h3").allTextContents();
  resultado.bundledState = await mp.locator("#mp-bundled-state").textContent();
  resultado.installedBefore = await mp.locator("#mp-installed .mp-card").count();

  // Instalar la primera bundled ("Contador de selección" en orden alfabético).
  const primerBoton = mp.locator("#mp-bundled .mp-card button.mp-btn").first();
  const hayInstalar = (await primerBoton.count()) > 0;
  if (hayInstalar) {
    await primerBoton.click();
    await wait(1500);
    resultado.installedAfter = await mp.locator("#mp-installed .mp-card").count();
    resultado.installedNames = await mp.locator("#mp-installed .mp-card h3").allTextContents();
    resultado.instaladaBundledBadge = await mp.locator("#mp-bundled .mp-card .mp-badge").allTextContents();
  }
  await mp.screenshot({ path: join(APP_DIR, "docs", "evidence", "marketplace-bundled-2026-12-07.png") });
}

const out = join(APP_DIR, "docs", "evidence", "marketplace-bundled-2026-12-07.json");
writeFileSync(out, JSON.stringify(resultado, null, 2));
console.log(JSON.stringify(resultado, null, 2));

await app.close();
console.log("EVIDENCE:", out);
