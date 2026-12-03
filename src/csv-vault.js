"use strict";

/**
 * Importación/exportación CSV para la bóveda local.
 *
 * Formatos soportados:
 *  - Chrome:    name,url,username,password,note
 *  - Bitwarden: folder,favorite,type,name,notes,fields,reprompt,
 *               login_uri,login_username,login_password,login_totp
 *
 * Todo es puro (sin disco, sin red) para poder probar el parser y el
 * serializador con vectores reales de ambos productos.
 */

function quitarBom(texto) {
  return String(texto ?? "").replace(/^\uFEFF/, "");
}

/**
 * Parser CSV RFC 4180 suficiente para exportaciones de gestores:
 * comillas dobles, comas y saltos de línea dentro de campos, CRLF/LF.
 */
function parsearCSV(texto) {
  const fuente = quitarBom(texto);
  const filas = [];
  let fila = [];
  let campo = "";
  let entreComillas = false;
  let i = 0;
  while (i < fuente.length) {
    const caracter = fuente[i];
    if (entreComillas) {
      if (caracter === '"') {
        if (fuente[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        entreComillas = false;
        i += 1;
        continue;
      }
      campo += caracter;
      i += 1;
      continue;
    }
    if (caracter === '"' && campo.length === 0) {
      entreComillas = true;
      i += 1;
      continue;
    }
    if (caracter === ",") {
      fila.push(campo);
      campo = "";
      i += 1;
      continue;
    }
    if (caracter === "\r" || caracter === "\n") {
      if (caracter === "\r" && fuente[i + 1] === "\n") i += 1;
      fila.push(campo);
      if (fila.some((valor) => String(valor).trim() !== "")) filas.push(fila);
      fila = [];
      campo = "";
      i += 1;
      continue;
    }
    campo += caracter;
    i += 1;
  }
  fila.push(campo);
  if (fila.some((valor) => String(valor).trim() !== "")) filas.push(fila);
  return filas;
}

function normalizarCabecera(valor) {
  return quitarBom(valor).trim().toLowerCase();
}

function mapaCabeceras(cabeceras) {
  const mapa = new Map();
  for (const [indice, cabecera] of cabeceras.entries()) {
    const clave = normalizarCabecera(cabecera);
    if (!mapa.has(clave)) mapa.set(clave, indice);
  }
  return mapa;
}

function tiene(mapa, ...nombres) {
  return nombres.some((nombre) => mapa.has(nombre));
}

function detectarFormato(cabeceras = []) {
  const mapa = mapaCabeceras(cabeceras);
  if (tiene(mapa, "login_uri", "login_username", "login_password")) return "bitwarden";
  if (tiene(mapa, "url") && tiene(mapa, "username") && tiene(mapa, "password")) return "chrome";
  if (tiene(mapa, "origin") && tiene(mapa, "username") && tiene(mapa, "password")) return "barry";
  return "desconocido";
}

function valor(fila, mapa, ...nombres) {
  for (const nombre of nombres) {
    const indice = mapa.get(nombre);
    if (indice !== undefined) return String(fila[indice] ?? "").trim();
  }
  return "";
}

function primerUrl(valorCrudo) {
  const texto = String(valorCrudo || "").trim();
  if (!texto) return "";
  const match = texto.match(/(?:https?|androidapp|iosapp):\/\/[^\s,;]+/i);
  return match ? match[0] : texto;
}

function filaBitwardenEsLogin(fila, mapa) {
  const tipo = valor(fila, mapa, "type").toLowerCase();
  if (!tipo) return true;
  return tipo === "login" || tipo === "1";
}

/**
 * Importa CSV y devuelve entradas normalizadas. No decide duplicados:
 * esa parte la resuelve la bóveda para poder reportar omitidas.
 */
function importarCSV(texto, { formato = "auto" } = {}) {
  const filas = parsearCSV(texto);
  if (!filas.length) return { ok: false, error: "csv_vacio" };
  const cabeceras = filas[0];
  const detectado = String(formato || "auto") === "auto" ? detectarFormato(cabeceras) : String(formato);
  if (!["chrome", "bitwarden", "barry"].includes(detectado)) {
    return { ok: false, error: "formato_desconocido" };
  }
  const mapa = mapaCabeceras(cabeceras);
  const entradas = [];
  let invalidas = 0;
  let ignoradas = 0;
  for (const fila of filas.slice(1)) {
    if (!fila.some((valorCelda) => String(valorCelda).trim() !== "")) continue;
    if (detectado === "bitwarden" && !filaBitwardenEsLogin(fila, mapa)) {
      ignoradas += 1;
      continue;
    }
    const origin = detectado === "bitwarden"
      ? primerUrl(valor(fila, mapa, "login_uri"))
      : valor(fila, mapa, "url", "origin");
    const password = detectado === "bitwarden"
      ? valor(fila, mapa, "login_password")
      : valor(fila, mapa, "password");
    if (!origin || !password) {
      invalidas += 1;
      continue;
    }
    const username = detectado === "bitwarden"
      ? valor(fila, mapa, "login_username")
      : valor(fila, mapa, "username");
    const name = valor(fila, mapa, "name") || origin;
    const note = detectado === "bitwarden"
      ? valor(fila, mapa, "notes")
      : valor(fila, mapa, "note", "notes");
    const totp = detectado === "bitwarden" ? valor(fila, mapa, "login_totp") : valor(fila, mapa, "totp");
    entradas.push({
      name,
      origin,
      username,
      password,
      note,
      ...(totp ? { totp } : {}),
    });
  }
  return { ok: true, formato: detectado, entradas, invalidas, ignoradas };
}

function escaparCelda(valorCelda) {
  const texto = String(valorCelda ?? "");
  if (/[",\r\n]/.test(texto)) return `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

function serializar(filas) {
  return `${filas.map((fila) => fila.map(escaparCelda).join(",")).join("\r\n")}\r\n`;
}

const CABECERAS = Object.freeze({
  chrome: ["name", "url", "username", "password", "note"],
  bitwarden: [
    "folder", "favorite", "type", "name", "notes", "fields", "reprompt",
    "login_uri", "login_username", "login_password", "login_totp",
  ],
});

/**
 * Exporta en claro. `chrome` no puede representar TOTP; `bitwarden` sí lo
 * incluye en login_totp. La exportación cifrada es la vía completa.
 */
function exportarCSV(entradas = [], formato = "chrome") {
  const normalizado = CABECERAS[formato] ? formato : "chrome";
  const filas = [CABECERAS[normalizado]];
  for (const entrada of entradas) {
    if (!entrada?.origin || !entrada?.password) continue;
    const name = entrada.name || entrada.origin;
    if (normalizado === "chrome") {
      filas.push([
        name,
        entrada.origin,
        entrada.username || "",
        entrada.password,
        entrada.note || "",
      ]);
    } else {
      filas.push([
        "", // folder
        "0", // favorite
        "login", // type
        name,
        entrada.note || "",
        "", // fields
        "0", // reprompt
        entrada.origin,
        entrada.username || "",
        entrada.password,
        entrada.totp || "",
      ]);
    }
  }
  return serializar(filas);
}

module.exports = {
  parsearCSV,
  detectarFormato,
  importarCSV,
  exportarCSV,
  CABECERAS,
};
