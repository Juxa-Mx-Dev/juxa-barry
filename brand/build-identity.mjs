#!/usr/bin/env node
/**
 * Barry by JUXA — paquete de identidad (A1, 2026-12-03)
 *
 * Maestro: b minúscula azul JUXA sobre porcelana; el rayo es el contador
 * (hueco) del bowl. Una sola forma, dos lecturas. B 1.35×, bolt 66×112.
 *
 * Genera:
 *   assets/identity/barry-icon.svg            icono maestro 512
 *   assets/identity/barry-favicon.svg         favicon óptico 16/32
 *   assets/identity/barry-mark-mono.svg       una tinta
 *   assets/identity/barry-mark-mono-white.svg blanco
 *   assets/identity/barry-logo.svg            lockup claro 300×96
 *   assets/identity/barry-logo-dark.svg       lockup oscuro
 *   assets/barry-mark.svg                     (producción Native toolbar)
 *   assets/barry-favicon.svg
 *   assets/barry-logo.svg / barry-logo-dark.svg
 *   assets/barry-mark-mono.svg / barry-mark-mono-white.svg
 */

import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const ID = resolve(ROOT, "assets/identity");
const A = resolve(ROOT, "assets");
mkdirSync(ID, { recursive: true });

const BLUE = "#2A5FD9";
const PORCELAIN = "#F8FAFF";
const ICE = "#DEE9FC";
const INK = "#0E1B2E";
const SLATE = "#5A6B82";

const TILE = `
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${PORCELAIN}"/>
      <stop offset="1" stop-color="${ICE}"/>
    </linearGradient>
    <mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#fff"/>
      <path d="M286 249 L241 314 H263 L248 363 L311 298 H286 L301 249 Z" fill="#000" stroke="#000" stroke-width="6" stroke-linejoin="round"/>
    </mask>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="116" fill="url(#tile)" stroke="${INK}" stroke-opacity="0.16" stroke-width="4"/>`;

const STEM = "M174 148 H224 V384 H162 V160 A12 12 0 0 1 174 148 Z";
const BOWL = "M193 306 a81 81 0 1 0 162 0 a81 81 0 1 0 -162 0 Z";
const MARK = `<g transform="translate(256 256) scale(1.35) translate(-256 -256)"><g transform="translate(-3 -11)" mask="url(#hole)"><path d="${STEM}" fill="${BLUE}"/><path d="${BOWL}" fill="${BLUE}"/></g></g>`;

const SVG = (name, body, w = 512, h = 512) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${name}">\n${body}\n</svg>\n`;

/* ------------------------------------------------------------------ */
/* Icono maestro y favicon                                             */
/* ------------------------------------------------------------------ */
const icon = SVG(
  "Barry by JUXA",
  `${TILE}${MARK}`
);

const favicon = SVG(
  "Barry by JUXA",
  `<defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${PORCELAIN}"/><stop offset="1" stop-color="${ICE}"/>
    </linearGradient>
    <mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#fff"/>
      <path d="M288 246 L240 314 H264 L248 368 L314 298 H288 L303 246 Z" fill="#000" stroke="#000" stroke-width="7" stroke-linejoin="round"/>
    </mask>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="116" fill="url(#tile)" stroke="${INK}" stroke-opacity="0.16" stroke-width="4"/>
  <g transform="translate(256 256) scale(1.30) translate(-256 -256)"><g transform="translate(-2.5 -11.5)" mask="url(#hole)"><path d="${STEM}" fill="${BLUE}"/><path d="${BOWL}" fill="${BLUE}"/></g></g>`
);

/* ------------------------------------------------------------------ */
/* Mono / blanco (sin tile)                                            */
/* ------------------------------------------------------------------ */
const mono = (color) => SVG(
  "Barry",
  `<defs>
    <mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#fff"/>
      <path d="M286 249 L241 314 H263 L248 363 L311 298 H286 L301 249 Z" fill="#000" stroke="#000" stroke-width="6" stroke-linejoin="round"/>
    </mask>
  </defs>
  <g transform="translate(256 256) scale(1.35) translate(-256 -256)"><g transform="translate(-3 -11)" mask="url(#hole)"><path d="${STEM}" fill="${color}"/><path d="${BOWL}" fill="${color}"/></g></g>`
);

/* ------------------------------------------------------------------ */
/* Lockup compacto 300×96 (icono + “Barry”, JUXA va aparte)            */
/* ------------------------------------------------------------------ */
const lockup = (dark) => {
  const word = dark ? "#F1F7F2" : INK;
  return SVG(
    "Barry by JUXA",
    `<g transform="translate(0 0) scale(0.1875)">${TILE}${MARK}</g>
     <text x="112" y="64" font-family="'Inter Tight','Inter','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif" font-size="52" font-weight="700" letter-spacing="-0.03em" fill="${word}">Barry</text>`,
    300,
    96
  );
};

/* ------------------------------------------------------------------ */
/* Escribir                                                            */
/* ------------------------------------------------------------------ */
const files = {
  "barry-icon.svg": icon,
  "barry-favicon.svg": favicon,
  "barry-mark-mono.svg": mono(INK),
  "barry-mark-mono-white.svg": mono("#FFFFFF"),
  "barry-logo.svg": lockup(false),
  "barry-logo-dark.svg": lockup(true),
};
for (const [name, body] of Object.entries(files)) {
  writeFileSync(resolve(ID, name), body);
}
// producción (mismos nombres que consumen Native y web)
for (const name of ["barry-mark.svg", "barry-favicon.svg", "barry-logo.svg", "barry-logo-dark.svg", "barry-mark-mono.svg", "barry-mark-mono-white.svg"]) {
  copyFileSync(resolve(ID, name === "barry-mark.svg" ? "barry-icon.svg" : name), resolve(A, name));
}
console.log(`OK identidad A1 en ${ID}`);
