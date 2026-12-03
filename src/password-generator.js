"use strict";

/**
 * Generador de contraseñas de Barry (clean-room, sin red).
 * Funciones puras con inyección de aleatoriedad para tests deterministas.
 */

const MINIMO = 8;
const MAXIMO = 128;
const AMBIGUOS = new Set("Il1O0o`'\"");

const MAYUS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUS = "abcdefghijkmnopqrstuvwxyz";
const NUMEROS = "23456789";
const SIMBOLOS = "!#$%&*+-=?@^_";
const PALABRAS = [
  "ancla", "bosque", "cobre", "duna", "estrella", "faro", "gema", "hielo",
  "isla", "jade", "kiwi", "luna", "marea", "nube", "olivo", "perla",
  "quetzal", "roble", "solar", "tigre", "uva", "volcan", "wifi", "yate",
  "zafiro", "ambar", "brisa", "cactus", "delfin", "eclipse",
];

function aleatorio(bytes = 4) {
  return Math.floor(Math.random() * (bytes === 4 ? 2 ** 32 : 10 ** bytes));
}

function entropiaBits(longitud, alfabeto) {
  if (!longitud || !alfabeto) return 0;
  return Math.round(longitud * Math.log2(alfabeto));
}

/**
 * Genera una contraseña aleatoria con al menos un carácter de cada grupo
 * activo. Nunca devuelve menos de 8 ni más de 128.
 */
function generarPassword({ longitud = 20, mayusculas = true, minusculas = true, numeros = true, simbolos = true, evitarAmbiguos = true, rnd = aleatorio } = {}) {
  const n = Math.min(MAXIMO, Math.max(MINIMO, Math.floor(Number(longitud) || 20)));
  const grupos = [];
  if (mayusculas) grupos.push(MAYUS);
  if (minusculas) grupos.push(MINUS);
  if (numeros) grupos.push(NUMEROS);
  if (simbolos) grupos.push(SIMBOLOS);
  if (!grupos.length) grupos.push(MINUS);

  const filtro = (s) => (evitarAmbiguos ? [...s].filter((c) => !AMBIGUOS.has(c)).join("") : s);
  const alfabeto = filtro(grupos.join(""));
  if (!alfabeto) return generarPassword({ ...arguments[0], evitarAmbiguos: false });

  const out = [];
  for (const grupo of grupos) {
    const limpio = filtro(grupo) || grupo;
    out.push(limpio[rnd() % limpio.length]);
  }
  while (out.length < n) out.push(alfabeto[rnd() % alfabeto.length]);
  // Fisher-Yates con la rnd inyectada.
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rnd() % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, n).join("");
}

/** Passphrase de palabras + separador; legible y fuerte. */
function generarPassphrase({ palabras = 4, separador = "-", rnd = aleatorio } = {}) {
  const n = Math.min(8, Math.max(3, Math.floor(Number(palabras) || 4)));
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(PALABRAS[rnd() % PALABRAS.length]);
  return out.join(separador);
}

/** Fuerza honesta por longitud y variedad, sin prometer "invulnerable". */
function fuerza(password) {
  const p = String(password || "");
  let grupos = 0;
  if (/[A-Z]/.test(p)) grupos += 1;
  if (/[a-z]/.test(p)) grupos += 1;
  if (/[0-9]/.test(p)) grupos += 1;
  if (/[^A-Za-z0-9]/.test(p)) grupos += 1;
  const alfabeto = grupos === 0 ? 1 : Math.pow(2, grupos) * 16;
  const bits = entropiaBits(p.length, alfabeto);
  const nivel = bits >= 90 ? "fuerte" : bits >= 60 ? "media" : "débil";
  return { longitud: p.length, grupos, bits, nivel };
}

module.exports = { generarPassword, generarPassphrase, fuerza, entropiaBits, MINIMO, MAXIMO };
