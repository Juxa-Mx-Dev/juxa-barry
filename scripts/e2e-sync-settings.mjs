import { _electron as electron } from "/Users/adnduarte/juxa-barry/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ELECTRON = "/Users/adnduarte/juxa-barry/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron";
const APP_DIR = "/Users/adnduarte/juxa-barry";
const DIR = `/tmp/juxy-sync-settings-${Date.now()}`;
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
await wait(1500);

const r = { shell: !!shell, errores: [] };
if (shell) {
  shell.on("pageerror", (e) => r.errores.push(String(e).slice(0, 120)));
  await shell.locator("#settings").click();
  await wait(1200);
  r.modalAbierto = await shell.locator("#settings-modal").isVisible().catch(() => false);
  r.tieneInput = (await shell.locator("#settings-sync-codigo").count()) > 0;
  r.tieneEstado = (await shell.locator("#settings-sync-estado").count()) > 0;
  r.titulo = await shell.locator(".barry-setting-card h3", { hasText: "Sincronizar" }).count();
  // probar emparejar con código corto -> error controlado
  if (r.tieneInput) {
    await shell.locator("#settings-sync-codigo").fill("abc");
    await shell.locator(".barry-setting-card button", { hasText: "Emparejar" }).click();
    await wait(400);
    r.estadoCorto = await shell.locator("#settings-sync-estado").textContent();
  }
  const btnGen = shell.locator(".barry-setting-card button", { hasText: "Generar código" });
  r.tieneGenerar = (await btnGen.count()) > 0;
  if (r.tieneGenerar) {
    await btnGen.first().click();
    await wait(1800);
    r.qrVisible = await shell.locator("#settings-sync-qr").isVisible().catch(() => false);
    const src = await shell.locator("#settings-sync-qr").getAttribute("src").catch(() => null);
    r.qrData = typeof src === "string" && src.startsWith("data:image");
  }
  await shell.screenshot({ path: join(APP_DIR, "docs", "evidence", "sync-settings-2026-12-07.png") });
}

const out = join(APP_DIR, "docs", "evidence", "sync-settings-2026-12-07.json");
mkdirSync(join(APP_DIR, "docs", "evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
const ok = r.shell && r.modalAbierto && r.tieneInput && r.tieneEstado && r.titulo >= 1 && /8 caracteres/i.test(r.estadoCorto || "") && r.tieneGenerar && r.qrVisible && r.qrData;
console.log("SYNC_SETTINGS:", ok ? "PASS" : "FAIL");
await app.close();
process.exit(ok ? 0 : 1);
