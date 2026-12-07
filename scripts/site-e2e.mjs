import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const SITE = "https://juxa-barry-web-staging-571188952452.us-central1.run.app";
const out = "docs/evidence/site-e2e-2026-12-03";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errores = [];
page.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
page.on("pageerror", (e) => errores.push(String(e)));

const t0 = Date.now();
await page.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
const home = {
  ms: Date.now() - t0,
  title: await page.title(),
  h1: (await page.locator("h1").first().textContent().catch(() => ""))?.trim(),
  ctaDescarga: await page.locator('a:has-text("Descargar"), a[href*="releases"]').count(),
  devLink: await page.locator('a[href*="developers"]').count(),
  windowsSoon: await page.locator('.download-card--soon').count(),
};
await page.screenshot({ path: `${out}/01-home.png`, fullPage: true });

const t1 = Date.now();
await page.goto(`${SITE}/developers/`, { waitUntil: "networkidle", timeout: 60000 });
const dev = {
  ms: Date.now() - t1,
  title: await page.title(),
  form: await page.locator("form").count(),
  inputs: await page.locator("input, select, textarea").count(),
  h1: (await page.locator("h1").first().textContent().catch(() => ""))?.trim(),
};
await page.screenshot({ path: `${out}/02-developers.png`, fullPage: true });

// Enlace de descarga: debe apuntar al release público y responder.
const href = await page.locator('a[href*="releases/latest"]').first().getAttribute("href").catch(() => null);
let descarga = null;
if (href) {
  const r = await page.request.get(href, { maxRedirects: 5 }).catch(() => null);
  descarga = { href, status: r?.status() ?? null, url: r?.url() ?? null };
}

// Mobile 390.
const movil = await browser.newPage({ viewport: { width: 390, height: 844 } });
await movil.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
const overflow = await movil.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
await movil.screenshot({ path: `${out}/03-mobile.png`, fullPage: true });

console.log(JSON.stringify({ home, dev, descarga, mobileOverflow: overflow, errores: errores.slice(0, 8) }, null, 2));
await browser.close();
