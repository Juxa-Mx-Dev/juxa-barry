import { _electron as electron } from "playwright";
import { mkdirSync } from "node:fs";

const out = "docs/evidence/live-e2e-2026-12-03";
mkdirSync(out, { recursive: true });

const env = { ...process.env, BARRY_ADS_URL: "https://juxa-ads-staging-571188952452.us-central1.run.app" };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: "/Applications/Barry by JUXA.app/Contents/MacOS/Barry by JUXA",
  args: [],
  env,
});
const page = await app.firstWindow();
const errores = [];
page.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
await page.waitForLoadState("domcontentloaded");
await page.waitForTimeout(800);

// La primera página es el shell (BaseWindow); la nueva pestaña vive en un
// WebContentsView. Auditamos el shell real: barra de URL, pestañas y menú.
const inicio = {
  title: await page.title(),
  url: page.url(),
  urlBar: await page.locator("#url").count(),
  tabs: await page.locator(".barry-tab").count(),
  botones: await page.locator("button").count(),
};
await page.screenshot({ path: `${out}/01-inicio.png`, fullPage: true });

const t0 = Date.now();
await page.locator("#url").fill("you tube");
await page.locator("#url").press("Enter");
await page.waitForTimeout(3000);
const despues = {
  url: page.url(),
  title: await page.title(),
  ms: Date.now() - t0,
  resultados: await page.locator(".result").count().catch(() => 0),
  oficial: await page.locator(".oficial-card").count().catch(() => 0),
  patrocinado: await page.locator(".sponsor:visible").count().catch(() => 0),
};
await page.screenshot({ path: `${out}/02-busqueda.png`, fullPage: true });

console.log(JSON.stringify({ inicio, despues, errores: errores.slice(0, 5) }, null, 2));
await app.close();
