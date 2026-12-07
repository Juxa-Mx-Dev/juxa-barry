import { chromium } from "playwright";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const out = "docs/evidence/a11y-native-2026-12-03";
mkdirSync(out, { recursive: true });
const pages = { start: "src/renderer/start.html", shell: "src/renderer/index.html", error: "src/renderer/error.html" };
const browser = await chromium.launch();
const resumen = {};
for (const [nombre, archivo] of Object.entries(pages)) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(pathToFileURL(`${process.cwd()}/${archivo}`).href, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  await page.addScriptTag({ path: axePath });
  const r = await page.evaluate(async () => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
  resumen[nombre] = { violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })), passes: r.passes.length };
  await page.close();
}
writeFileSync(`${out}/axe-pages.json`, JSON.stringify(resumen, null, 2));
console.log(JSON.stringify(resumen, null, 2));
await browser.close();
