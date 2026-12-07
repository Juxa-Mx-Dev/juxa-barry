import { _electron as electron } from "playwright";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const out = "docs/evidence/a11y-native-2026-12-03";
mkdirSync(out, { recursive: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ executablePath: "/Applications/Barry by JUXA.app/Contents/MacOS/Barry by JUXA", args: [], env });
const page = await app.firstWindow();
await page.waitForLoadState("domcontentloaded");
await page.waitForTimeout(1500);
await page.addScriptTag({ path: axePath });
const resultado = await page.evaluate(async () => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
const resumen = {
  url: page.url(),
  violations: resultado.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })),
  passes: resultado.passes.length,
};
writeFileSync(`${out}/axe-shell.json`, JSON.stringify(resumen, null, 2));
console.log(JSON.stringify(resumen, null, 2));
await app.close();
