#!/usr/bin/env node
/**
 * Barry — generador de conceptos v3.1
 *
 * 5 propuestas. P1/P2/P5: 5 rondas. P3/P4: 8 rondas (rayo protagonista +
 * tinte azul JUXA). Cada ronda es un asset real, no una ilustración.
 *
 * Salida: assets/concepts-v3/
 *   pN-rN.svg        estados de pulido
 *   pN-icon.svg      maestro final
 *   pN-favicon.svg   variante óptica 16 px
 *   pN-mono.svg      una tinta
 *   pN-white.svg     blanco
 *   pN-lockup-light.svg / pN-lockup-dark.svg
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, "../assets/concepts-v3");
mkdirSync(OUT, { recursive: true });

const S = (name, body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="${name}">\n${body}\n</svg>\n`;
const L = (name, body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1240 360" width="1240" height="360" role="img" aria-label="${name}">\n${body}\n</svg>\n`;

const rr = (x, y, w, h, r) =>
  `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
const cir = (cx, cy, r) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;

/* ------------------------------------------------------------------ */
/* Paletas                                                             */
/* ------------------------------------------------------------------ */
const P = {
  p1: {
    id: "p1", name: "Vector", tagline: "Grafito · Lima",
    tileA: "#242B34", tileB: "#0C1014",
    accent: "#CDF25B", accent2: "#E3FF8C", paper: "#F3F6EE",
    ink: "#0C1014", muted: "#5C6773", rounds: 5,
  },
  p2: {
    id: "p2", name: "Orbe", tagline: "Midnight · Ámbar",
    tileA: "#122038", tileB: "#060C16",
    accent: "#FFB020", accent2: "#FFD37A", paper: "#F7F1E4",
    ink: "#070D18", muted: "#8C9CB4", rounds: 5,
  },
  p3: {
    id: "p3", name: "Suizo", tagline: "Porcelana · Azul JUXA",
    tileA: "#F8FAFF", tileB: "#DEE9FC",
    accent: "#2A5FD9", // azul JUXA (solo el rayo)
    accent2: "#A9C6FF",
    cobalt: "#1D4ED8",
    paper: "#FFFFFF", ink: "#0E1B2E", muted: "#5A6B82", rounds: 8,
  },
  p4: {
    id: "p4", name: "Editorial", tagline: "Ciruela · Coral · Azul JUXA",
    tileA: "#3A1746", tileB: "#151030",
    accent: "#FF5C45", accent2: "#FFB4A6",
    juxa: "#7FA7FF", // tinte azul JUXA sobre ciruela
    paper: "#FFF4EA", ink: "#1A0A23", muted: "#8C6E94", rounds: 8,
  },
  p5: {
    id: "p5", name: "Señal", tagline: "Bosque · Esmeralda",
    tileA: "#0E241A", tileB: "#040E09",
    accent: "#17C964", accent2: "#A7F3CF",
    paper: "#F1F7F2", ink: "#04100A", muted: "#6F8F7C", rounds: 5,
  },
};

const tileDefs = (p, id) => `
  <defs>
    <linearGradient id="${id}-tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.tileA}"/>
      <stop offset="1" stop-color="${p.tileB}"/>
    </linearGradient>
  </defs>`;

/* ------------------------------------------------------------------ */
/* P1 · Vector — B con contracorchetes de rayo                         */
/* ------------------------------------------------------------------ */
const p1 = {
  variant: "large",
  outer:
    "M186 128 H294 C352 128 384 154 384 202 C384 234 368 256 340 268 C376 278 396 306 396 348 C396 400 356 430 296 430 H186 Z",
  outerR3:
    "M190 128 H296 C352 128 384 154 384 202 C384 234 368 256 340 268 C376 278 394 306 394 348 C394 400 354 430 296 430 H190 Z",
  counterLarge:
    "M250 200 H292 L312 224 L292 248 H250 Z M250 312 H298 L322 340 L298 368 H250 Z",
  counterR3:
    "M252 198 H296 L318 224 L296 250 H252 Z M252 310 H302 L328 340 L302 370 H252 Z",
  counterSmall:
    "M250 200 H320 V248 H250 Z M250 312 H328 V368 H250 Z",
  mark(round) {
    const refined = round >= 3;
    const outer = refined ? this.outerR3 : this.outer;
    // a 16 px los contracorchetes se vuelven rectos para no embarrarse
    const counters = this.variant === "small" ? this.counterSmall : refined ? this.counterR3 : this.counterLarge;
    const fill = this.variant === "small" ? P.p1.accent : P.p1.accent;
    return `<path fill-rule="evenodd" fill="${fill}" d="${outer} ${counters}"/>`;
  },
};

/* ------------------------------------------------------------------ */
/* P2 · Orbe — cabeza de agente con antena rayo                        */
/* ------------------------------------------------------------------ */
const p2 = {
  variant: "large",
  bolt: "M272 48 L220 148 H256 L236 196 L296 100 H258 Z",
  boltSmall: "M278 40 L228 144 H264 L246 196 L306 96 H268 Z",
  headLarge: { x: 148, y: 172, w: 216, h: 196, rx: 64 },
  headSmall: { x: 136, y: 148, w: 240, h: 232, rx: 76 },
  visorLarge: { x: 182, y: 216, w: 148, h: 58, rx: 29 },
  visorSmall: { x: 172, y: 204, w: 168, h: 72, rx: 36 },
  mouth: { x: 234, y: 306, w: 44, h: 10, rx: 5 },
  mark(round) {
    const p = P.p2;
    if (round === 1) {
      const h = this.headLarge;
      return `<rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="${h.rx}" fill="#FFFFFF"/>
        <circle cx="222" cy="245" r="14" fill="${p.ink}"/>
        <circle cx="290" cy="245" r="14" fill="${p.ink}"/>`;
    }
    const small = this.variant === "small";
    const h = small ? this.headSmall : this.headLarge;
    const v = small ? this.visorSmall : this.visorLarge;
    const bolt = small ? this.boltSmall : this.bolt;
    const eyeR = small ? 18 : 12;
    const mouth = small
      ? ""
      : round >= 3
        ? `<path d="M232 310 Q254 324 276 310" fill="none" stroke="${p.accent}" stroke-width="9" stroke-linecap="round"/>`
        : `<rect x="${this.mouth.x}" y="${this.mouth.y}" width="${this.mouth.w}" height="${this.mouth.h}" rx="${this.mouth.rx}" fill="${p.accent}"/>`;
    return `
      <path d="${bolt}" fill="${p.accent}"/>
      <rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="${h.rx}" fill="${p.paper}"/>
      <rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" rx="${v.rx}" fill="${p.ink}"/>
      <circle cx="222" cy="${v.y + v.h / 2}" r="${eyeR}" fill="${p.accent}"/>
      <circle cx="290" cy="${v.y + v.h / 2}" r="${eyeR}" fill="${p.accent}"/>
      ${mouth}`;
  },
};

/* ------------------------------------------------------------------ */
/* P3 · Suizo v2 — b tinta + rayo JUXA protagonista                    */
/* ------------------------------------------------------------------ */
const p3 = {
  variant: "large",
  // geometría previa (R1–R6)
  stem: { x: 196, y: 136, w: 64, h: 248 },
  bowl: "M234 310 a78 78 0 1 0 156 0 a78 78 0 1 0 -156 0 Z",
  counterRound: "M276 310 a36 36 0 1 0 72 0 a36 36 0 1 0 -72 0 Z",
  counterSmall: "M278 310 a34 34 0 1 0 68 0 a34 34 0 1 0 -68 0 Z",
  counterBoltSmall: "M320 268 L292 314 H308 L296 352 L336 306 H320 L332 268 Z",
  counterBoltBig: "M322 262 L288 318 H306 L292 362 L344 300 H324 L340 262 Z",
  sparkLarge: "M396 124 L362 194 H386 L370 230 L414 166 H392 L408 124 Z",
  sparkSmall: "M390 136 L366 196 H386 L372 226 L408 174 H390 L400 136 Z",
  // geometría v2 (R7–R8): una sola chispa, b centrada
  v2: {
    stemPath: "M170 148 H224 V384 H160 V158 A10 10 0 0 1 170 148 Z",
    bowl: "M196 306 a78 78 0 1 0 156 0 a78 78 0 1 0 -156 0 Z",
    counter: "M236 306 a38 38 0 1 0 76 0 a38 38 0 1 0 -76 0 Z",
    spark: "M330 128 L298 198 H318 L304 234 L354 166 H332 L346 128 Z",
    shift: "translate(-10 20.5)",
    sparkTransform: "translate(-204.4 -96.3) scale(1.6)",
  },
  mark(round) {
    const p = P.p3;
    const small = this.variant === "small";
    if (round >= 7) {
      const v = this.v2;
      return `<g transform="translate(256 256) scale(1.08) translate(-256 -256)">
        <g transform="${v.shift}"><path d="${v.stemPath}" fill="${p.ink}"/>
        <path fill-rule="evenodd" fill="${p.ink}" d="${v.bowl} ${v.counter}"/></g>
        <g transform="translate(327.2 172.8) scale(1.10) translate(-327.2 -172.8)">
          <path d="${v.spark}" transform="${v.sparkTransform}" fill="${p.accent}"/>
        </g></g>`;
    }
    // R1–R5: contador-bolt + chispa (dos rayos). R6: se quita el contador-bolt.
    const sparkColor = round >= 6 ? p.accent : round === 5 ? p.cobalt : p.ink;
    const counter =
      round === 1 ? this.counterRound : round === 2 ? this.counterBoltSmall : round === 6 ? this.counterRound : this.counterBoltBig;
    const spark = round >= 3 ? `<path d="${small ? this.sparkSmall : this.sparkLarge}" fill="${sparkColor}"/>` : "";
    return `<rect x="${this.stem.x}" y="${this.stem.y}" width="${this.stem.w}" height="${this.stem.h}" fill="${p.ink}"/>
      <path fill-rule="evenodd" fill="${p.ink}" d="${this.bowl} ${counter}"/>
      ${spark}`;
  },
};

/* ------------------------------------------------------------------ */
/* P4 · Editorial v2 — b coral + rayo azul JUXA                        */
/* ------------------------------------------------------------------ */
const p4 = {
  variant: "large",
  // geometría previa (R1–R6)
  stem: { x: 190, y: 132, w: 68, h: 252 },
  bowl: "M226 310 a84 84 0 1 0 168 0 a84 84 0 1 0 -168 0 Z",
  counterRound: "M276 310 a34 34 0 1 0 68 0 a34 34 0 1 0 -68 0 Z",
  counterSmall: "M278 310 a32 32 0 1 0 64 0 a32 32 0 1 0 -64 0 Z",
  counterBoltSmall: "M324 264 L294 314 H310 L298 354 L340 302 H322 L336 264 Z",
  counterBoltBig: "M326 258 L288 318 H308 L294 366 L350 300 H328 L344 258 Z",
  sparkLarge: "M402 120 L364 198 H390 L372 236 L422 164 H398 L414 120 Z",
  sparkSmall: "M396 132 L368 198 H390 L376 230 L416 172 H396 L406 132 Z",
  // geometría v2 (R7–R8): una sola chispa, b centrada
  v2: {
    stemPath: "M165 142 H223 V382 H155 V152 A10 10 0 0 1 165 142 Z",
    bowl: "M189 298 a84 84 0 1 0 168 0 a84 84 0 1 0 -168 0 Z",
    counter: "M233 298 a40 40 0 1 0 80 0 a40 40 0 1 0 -80 0 Z",
    spark: "M338 130 L302 200 H324 L310 228 L360 162 H338 L352 130 Z",
    shift: "translate(-10.5 20.6)",
    sparkTransform: "translate(-208.5 -99.4) scale(1.6)",
  },
  mark(round) {
    const p = P.p4;
    const small = this.variant === "small";
    if (round >= 7) {
      const v = this.v2;
      return `<g transform="translate(256 256) scale(1.08) translate(-256 -256)">
        <g transform="${v.shift}"><path d="${v.stemPath}" fill="${p.accent}"/>
        <path fill-rule="evenodd" fill="${p.accent}" d="${v.bowl} ${v.counter}"/></g>
        <g transform="translate(331.6 166.4) scale(1.10) translate(-331.6 -166.4)">
          <path d="${v.spark}" transform="${v.sparkTransform}" fill="${p.juxa}"/>
        </g></g>`;
    }
    // R1–R5: contador-bolt + chispa hueso. R6: se quita el contador-bolt y la chispa pasa a azul JUXA.
    const sparkColor = round >= 6 ? p.juxa : p.paper;
    const counter =
      round === 1 ? this.counterRound : round === 2 ? this.counterBoltSmall : round === 6 ? this.counterRound : this.counterBoltBig;
    const spark = round >= 3 ? `<path d="${small ? this.sparkSmall : this.sparkLarge}" fill="${sparkColor}"/>` : "";
    return `<rect x="${this.stem.x}" y="${this.stem.y}" width="${this.stem.w}" height="${this.stem.h}" fill="${p.accent}"/>
      <path fill-rule="evenodd" fill="${p.accent}" d="${this.bowl} ${counter}"/>
      ${spark}`;
  },
};

/* ------------------------------------------------------------------ */
/* P5 · Señal — b con anillo abierto y punto de señal                  */
/* ------------------------------------------------------------------ */
const p5 = {
  variant: "large",
  stem: `<rect x="192" y="136" width="68" height="248" fill="#17C964"/>`,
  ringOpen:
    `<path d="M312 236 A68 68 0 1 0 380 304" fill="none" stroke="#17C964" stroke-width="56" stroke-linecap="round"/>`,
  ringClosed:
    `<path fill-rule="evenodd" fill="#17C964" d="M232 304 a80 80 0 1 0 160 0 a80 80 0 1 0 -160 0 Z M276 304 a36 36 0 1 0 72 0 a36 36 0 1 0 -72 0 Z"/>`,
  dotLarge: `<circle cx="398" cy="216" r="13" fill="#A7F3CF"/>`,
  mark(round) {
    const p = P.p5;
    if (round === 1) {
      return `<rect x="192" y="136" width="68" height="248" fill="${p.accent}"/>
        <circle cx="312" cy="304" r="80" fill="${p.accent}"/>
        <circle cx="312" cy="304" r="36" fill="${p.ink}"/>`;
    }
    if (this.variant === "small") return `${this.stem}${this.ringClosed}`;
    if (round === 2) {
      return `${this.stem}
        <path fill-rule="evenodd" fill="${p.accent}" d="M232 304 a80 80 0 1 0 160 0 a80 80 0 1 0 -160 0 Z M276 304 a36 36 0 1 0 72 0 a36 36 0 1 0 -72 0 Z"/>`;
    }
    if (round === 3) return `${this.stem}${this.ringOpen}`;
    return `${this.stem}${this.ringOpen}${this.dotLarge}`;
  },
};

const C = { p1, p2, p3, p4, p5 };

/* ------------------------------------------------------------------ */
/* Tile por ronda                                                      */
/* ------------------------------------------------------------------ */
function tileSvg(p, round) {
  const defs = tileDefs(p, p.id);
  if (p.id === "p3") {
    if (round <= 4) {
      return `${defs}<rect x="16" y="16" width="480" height="480" rx="120" fill="#FFFFFF" stroke="${p.ink}" stroke-opacity="0.12" stroke-width="3"/>`;
    }
    const strong = round >= 6;
    return `${defs}<rect x="16" y="16" width="480" height="480" rx="120" fill="url(#${p.id}-tile)" stroke="${p.ink}" stroke-opacity="${strong ? "0.16" : "0.10"}" stroke-width="${strong ? 4 : 3}"/>`;
  }
  if (p.id === "p4") {
    if (round <= 4) return `${defs}<rect x="16" y="16" width="480" height="480" rx="120" fill="#1A0A23"/>`;
    const strong = round >= 6;
    return `${defs}<rect x="16" y="16" width="480" height="480" rx="120" fill="url(#${p.id}-tile)"/>${
      strong ? `<rect x="16" y="16" width="480" height="480" rx="120" fill="none" stroke="${p.juxa}" stroke-opacity="0.10" stroke-width="2"/>` : ""
    }`;
  }
  return `${defs}${round <= 3 ? `<rect x="16" y="16" width="480" height="480" rx="120" fill="${p.tileB}"/>` : `<rect x="16" y="16" width="480" height="480" rx="120" fill="url(#${p.id}-tile)"/>`}`;
}

function iconSvg(p, round) {
  const small = (p.id === "p3" || p.id === "p4") ? round === 7 : round === 5;
  C[p.id].variant = small ? "small" : "large";
  const body = `${tileSvg(p, round)}${C[p.id].mark(round)}`;
  C[p.id].variant = "large";
  return S(`${p.name} — ronda ${round}`, body);
}

/* ------------------------------------------------------------------ */
/* Mono / blanco                                                       */
/* ------------------------------------------------------------------ */
function monoMark(p, color) {
  switch (p.id) {
    case "p1":
      return `<path fill-rule="evenodd" fill="${color}" d="${p1.outerR3} ${p1.counterR3}"/>`;
    case "p2": {
      const h = p2.headLarge, v = p2.visorLarge;
      return `<path d="${p2.bolt}" fill="${color}"/>
        <path fill-rule="evenodd" fill="${color}" d="${rr(h.x, h.y, h.w, h.h, h.rx)} ${rr(v.x, v.y, v.w, v.h, v.rx)} ${cir(222, 245, 12)} ${cir(290, 245, 12)}"/>`;
    }
    case "p3":
      return `<g transform="translate(256 256) scale(1.08) translate(-256 -256)">
        <g transform="${p3.v2.shift}"><path d="${p3.v2.stemPath}" fill="${color}"/>
        <path fill-rule="evenodd" fill="${color}" d="${p3.v2.bowl} ${p3.v2.counter}"/></g>
        <g transform="translate(327.2 172.8) scale(1.10) translate(-327.2 -172.8)">
          <path d="${p3.v2.spark}" transform="${p3.v2.sparkTransform}" fill="${color}"/>
        </g></g>`;
    case "p4":
      return `<g transform="translate(256 256) scale(1.08) translate(-256 -256)">
        <g transform="${p4.v2.shift}"><path d="${p4.v2.stemPath}" fill="${color}"/>
        <path fill-rule="evenodd" fill="${color}" d="${p4.v2.bowl} ${p4.v2.counter}"/></g>
        <g transform="translate(331.6 166.4) scale(1.10) translate(-331.6 -166.4)">
          <path d="${p4.v2.spark}" transform="${p4.v2.sparkTransform}" fill="${color}"/>
        </g></g>`;
    case "p5":
      return `<rect x="192" y="136" width="68" height="248" fill="${color}"/>
        <path d="M312 236 A68 68 0 1 0 380 304" fill="none" stroke="${color}" stroke-width="56" stroke-linecap="round"/>
        <circle cx="398" cy="216" r="13" fill="${color}"/>`;
  }
  return "";
}

/* ------------------------------------------------------------------ */
/* Lockup                                                              */
/* ------------------------------------------------------------------ */
const fonts = {
  p1: `'Inter','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif`,
  p2: `'Inter','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif`,
  p3: `'Inter Tight','Inter','SF Pro Display',-apple-system,BlinkMacSystemFont,sans-serif`,
  p4: `Georgia,'Iowan Old Style','Times New Roman',serif`,
  p5: `'Inter','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif`,
};

function lockup(p, mode) {
  const dark = mode === "dark";
  const word = dark ? p.paper : p.ink;
  const iconRound = p.rounds; // maestro final
  const tileMarkup = `${tileDefs(p, p.id)}${tileSvg(p, iconRound)}${C[p.id].mark(iconRound)}`;
  const isSerif = p.id === "p4";
  const weight = isSerif ? 600 : 700;
  const spacing = isSerif ? "-0.015em" : "-0.035em";
  const size = isSerif ? 168 : 160;
  return L(`${p.name} — lockup ${mode}`, `
  <g transform="translate(48 62) scale(0.46)">${tileMarkup}</g>
  <text x="300" y="232" font-family="${fonts[p.id]}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" fill="${word}">Barry</text>
  <text x="304" y="280" font-family="${fonts[p.id]}" font-size="28" font-weight="500" letter-spacing="0.16em" fill="${p.muted}">BROWSER</text>`);
}

/* ------------------------------------------------------------------ */
/* Escribir                                                            */
/* ------------------------------------------------------------------ */
let count = 0;
for (const p of Object.values(P)) {
  for (let r = 1; r <= p.rounds; r++) {
    writeFileSync(resolve(OUT, `${p.id}-r${r}.svg`), iconSvg(p, r));
    count++;
  }
  const masterRound = p.rounds; // P3/P4 = 8, resto = 5 (R5 es variante 16 px en P1/P2/P5)
  const iconRound = p.id === "p1" || p.id === "p2" || p.id === "p5" ? 4 : p.rounds;
  const favRound = p.id === "p1" || p.id === "p2" || p.id === "p5" ? 5 : 7;
  writeFileSync(resolve(OUT, `${p.id}-icon.svg`), iconSvg(p, iconRound));
  writeFileSync(resolve(OUT, `${p.id}-favicon.svg`), iconSvg(p, favRound));
  count += 2;
  writeFileSync(resolve(OUT, `${p.id}-mono.svg`), S(`${p.name} — mono`, monoMark(p, p.mono || p.ink)));
  writeFileSync(resolve(OUT, `${p.id}-white.svg`), S(`${p.name} — blanco`, monoMark(p, "#FFFFFF")));
  count += 2;
  writeFileSync(resolve(OUT, `${p.id}-lockup-light.svg`), lockup(p, "light"));
  writeFileSync(resolve(OUT, `${p.id}-lockup-dark.svg`), lockup(p, "dark"));
  count += 2;
}
console.log(`OK ${count} SVG en ${OUT}`);
