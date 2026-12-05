"use strict";

/**
 * Bóveda local de contraseñas de Barry.
 *
 * - Contraseña maestra -> scrypt -> AES-256-GCM (todo el payload, no entrada
 *   por entrada). El archivo no contiene contraseñas en claro.
 * - Bloqueo por inactividad con reloj inyectable para tests.
 * - Migración del store legado (safeStorage) sin borrar el archivo anterior
 *   hasta haber escrito la bóveda nueva y descifrado todo.
 * - Import/export CSV Chrome/Bitwarden y exportación cifrada.
 * - TOTP (otpauth://) por entrada; el secreto nunca sale al renderer.
 *
 * Sin sync, sin red y sin depender del llavero del sistema: la contraseña
 * maestra es la única llave.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { PasswordStore } = require("./password-store");
const {
  normalizarKdf,
  kdfNuevo,
  derivarClave,
  cifrarConClave,
  descifrarConClave,
  aadBoveda,
  aadExportacion,
} = require("./vault-crypto");
const { exportarCSV, importarCSV } = require("./csv-vault");
const {
  parsearOtpauth,
  crearOtpauth,
  normalizarSecreto,
  generarTOTP,
  segundosRestantes,
} = require("./totp");

const MIN_MAESTRA = 10;
const MAX_MAESTRA = 1024;
const LOCK_MS_DEFECTO = 5 * 60 * 1000;

class VaultError extends Error {
  constructor(codigo, mensaje = codigo, detalle = null) {
    super(mensaje);
    this.name = "VaultError";
    this.code = codigo;
    if (detalle) this.detalle = detalle;
  }
}

function fallo(codigo, mensaje, detalle = null) {
  return new VaultError(codigo, mensaje || codigo, detalle);
}

function exigirDesbloqueada(boveda) {
  if (!boveda.estaDesbloqueada()) throw fallo("bloqueada");
}

function validarMaestra(password) {
  const texto = String(password ?? "");
  if (!texto.trim() || texto.length < MIN_MAESTRA) throw fallo("maestra_corta");
  if (texto.length > MAX_MAESTRA) throw fallo("maestra_larga");
  return texto;
}

function textoLimitado(valor, maximo) {
  return String(valor ?? "").trim().slice(0, maximo);
}

function nombreDesdeOrigen(origin) {
  try {
    return new URL(origin).host || origin;
  } catch {
    return origin;
  }
}

function normalizarTotp(valor, { origin = "", username = "" } = {}) {
  const crudo = String(valor ?? "").trim();
  if (!crudo) return null;
  if (/^otpauth:\/\//i.test(crudo)) {
    const parsed = parsearOtpauth(crudo);
    return crearOtpauth({
      secreto: parsed.secreto,
      emisor: parsed.emisor,
      cuenta: parsed.cuenta,
      etiqueta: parsed.etiqueta,
      algoritmo: parsed.algoritmo,
      digitos: parsed.digitos,
      periodo: parsed.periodo,
    });
  }
  const secreto = normalizarSecreto(crudo);
  return crearOtpauth({
    secreto,
    emisor: "Barry",
    cuenta: username || nombreDesdeOrigen(origin) || "cuenta",
  });
}

/**
 * Normaliza una entrada. Devuelve null si faltan sitio/contraseña. Si el TOTP
 * es inválido lo reporta para que la UI no lo guarde en silencio.
 */
function normalizarEntrada(entrada, { permitirTotpInvalido = false } = {}) {
  if (!entrada || typeof entrada !== "object") return null;
  const origin = textoLimitado(entrada.origin, 2048);
  const password = String(entrada.password ?? "");
  if (!origin || !password) return null;
  const username = String(entrada.username ?? "").trim().slice(0, 512);
  const name = textoLimitado(entrada.name || origin, 256) || origin;
  const note = String(entrada.note ?? "").slice(0, 5000);
  let totp = null;
  let totpInvalido = false;
  if (entrada.totp) {
    try {
      totp = normalizarTotp(entrada.totp, { origin, username });
    } catch {
      if (!permitirTotpInvalido) throw fallo("totp_invalido");
      totpInvalido = true;
    }
  }
  return {
    entrada: {
      name,
      origin,
      username,
      password,
      note,
      ...(totp ? { totp } : {}),
      createdAt: typeof entrada.createdAt === "string" ? entrada.createdAt : new Date().toISOString(),
      updatedAt: typeof entrada.updatedAt === "string" ? entrada.updatedAt : new Date().toISOString(),
    },
    totpInvalido,
  };
}

function huellaEntrada(entrada) {
  return `${String(entrada.origin).toLowerCase()}|${entrada.username}|${entrada.password}`;
}

function idNuevo() {
  return crypto.randomUUID?.() || `pw_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

class PasswordVault {
  constructor(file, {
    legacyFile = null,
    safeStorage = null,
    kdf = {},
    lockMs = LOCK_MS_DEFECTO,
    now = Date.now,
  } = {}) {
    if (!file) throw new Error("PasswordVault requiere un filePath");
    this.file = file;
    this.legacyFile = legacyFile;
    this.safeStorage = safeStorage;
    this.kdfConfig = kdf && typeof kdf === "object" ? { ...kdf } : {};
    this.lockMs = Math.max(1000, Number(lockMs) || LOCK_MS_DEFECTO);
    this.now = typeof now === "function" ? now : Date.now;
    this.key = null;
    this.kdf = null;
    this.entradas = [];
    this.ultimaActividad = 0;
  }

  existeArchivo() {
    try {
      return fs.existsSync(this.file);
    } catch {
      return false;
    }
  }

  estaDesbloqueada() {
    return Boolean(this.key);
  }

  msHastaBloqueo() {
    if (!this.key) return 0;
    return Math.max(0, this.lockMs - (this.now() - this.ultimaActividad));
  }

  touch() {
    if (!this.key) return false;
    this.ultimaActividad = this.now();
    return true;
  }

  bloquear() {
    if (this.key) {
      this.key.fill(0);
      this.key = null;
    }
    this.entradas = [];
    this.kdf = null;
    this.ultimaActividad = 0;
    return true;
  }

  /**
   * Solo lee la cabecera del store legado para saber cuántas entradas hay.
   * No descifra nada: no se expone ni se toca safeStorage al pintar Ajustes.
   */
  infoLegado() {
    if (!this.legacyFile) return { total: 0 };
    try {
      const raw = JSON.parse(fs.readFileSync(this.legacyFile, "utf8"));
      const total = Array.isArray(raw?.entradas) ? raw.entradas.length : 0;
      return { total };
    } catch {
      return { total: 0 };
    }
  }

  leerLegado() {
    if (!this.legacyFile) return { total: 0, entradas: [], fallidas: 0 };
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(this.legacyFile, "utf8"));
    } catch {
      throw fallo("legado_ilegible");
    }
    const total = Array.isArray(raw?.entradas) ? raw.entradas.length : 0;
    if (!total) return { total: 0, entradas: [], fallidas: 0 };
    let legado;
    try {
      legado = new PasswordStore(this.legacyFile, this.safeStorage);
    } catch {
      throw fallo("legado_ilegible");
    }
    const entradas = Array.isArray(legado.entradas) ? legado.entradas : [];
    return { total, entradas, fallidas: Math.max(0, total - entradas.length) };
  }

  estado() {
    if (this.key && this.msHastaBloqueo() <= 0) this.bloquear();
    const existe = this.existeArchivo();
    const legado = this.infoLegado();
    const desbloqueada = this.estaDesbloqueada();
    return {
      existe,
      bloqueada: !desbloqueada,
      desbloqueada,
      entradas: desbloqueada ? this.list() : [],
      lockMs: this.lockMs,
      legadoEntradas: legado.total,
      migracionPendiente: !existe && legado.total > 0,
      legadoPendiente: existe && legado.total > 0,
    };
  }

  crear(password) {
    if (this.existeArchivo()) throw fallo("ya_existe");
    const maestra = validarMaestra(password);
    const legado = this.leerLegado();
    if (legado.total > 0 && !legado.entradas.length) throw fallo("legado_ilegible");

    const entradas = [];
    let legadoInvalidas = 0;
    for (const vieja of legado.entradas) {
      const normal = normalizarEntrada(vieja, { permitirTotpInvalido: true });
      if (!normal) {
        legadoInvalidas += 1;
        continue;
      }
      entradas.push({ id: vieja.id || idNuevo(), ...normal.entrada });
    }
    if (legado.total > 0 && !entradas.length) throw fallo("legado_ilegible");

    this.kdf = kdfNuevo(this.kdfConfig);
    this.key = derivarClave(maestra, this.kdf);
    this.entradas = entradas;
    this.ultimaActividad = this.now();
    try {
      this.guardar();
    } catch (error) {
      this.bloquear();
      throw error;
    }
    if (legado.total > 0 && legado.fallidas === 0 && legadoInvalidas === 0) this.renombrarLegado();
    return {
      ok: true,
      entradas: this.entradas.length,
      migradas: entradas.length,
      legadoFallidas: legado.fallidas,
      legadoInvalidas,
    };
  }

  desbloquear(password) {
    if (!this.existeArchivo()) throw fallo("sin_vault");
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      throw fallo("boveda_danada");
    }
    if (raw?.tipo !== "barry-vault" || Number(raw?.version) !== 2) throw fallo("boveda_danada");
    let kdf;
    try {
      kdf = normalizarKdf(raw.kdf);
    } catch {
      throw fallo("boveda_danada");
    }
    let clave;
    try {
      clave = derivarClave(validarMaestra(password), kdf);
    } catch (error) {
      if (error?.code === "maestra_corta" || error?.code === "maestra_larga") throw error;
      throw fallo("boveda_danada");
    }
    let plano;
    try {
      plano = descifrarConClave(clave, raw.cifrado, aadBoveda(kdf));
    } catch {
      clave.fill(0);
      throw fallo("clave_incorrecta");
    }
    let payload;
    try {
      payload = JSON.parse(plano);
    } catch {
      clave.fill(0);
      throw fallo("boveda_danada");
    }
    if (!Array.isArray(payload?.entradas)) {
      clave.fill(0);
      throw fallo("boveda_danada");
    }
    const entradas = [];
    for (const item of payload.entradas) {
      let normal;
      try {
        normal = normalizarEntrada(item, { permitirTotpInvalido: false });
      } catch {
        normal = null;
      }
      if (!normal) {
        clave.fill(0);
        throw fallo("boveda_danada");
      }
      entradas.push({ id: String(item.id || idNuevo()), ...normal.entrada });
    }
    this.key = clave;
    this.kdf = kdf;
    this.entradas = entradas;
    this.ultimaActividad = this.now();
    return { ok: true, entradas: this.list().length };
  }

  guardar() {
    if (!this.key || !this.kdf) throw fallo("bloqueada");
    const payload = JSON.stringify({ version: 1, entradas: this.entradas });
    const sobre = cifrarConClave(this.key, payload, aadBoveda(this.kdf));
    const archivo = {
      version: 2,
      tipo: "barry-vault",
      kdf: this.kdf,
      cifrado: sobre,
    };
    const carpeta = path.dirname(this.file);
    const temporal = `${this.file}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(temporal, JSON.stringify(archivo, null, 2), { mode: 0o600 });
      fs.renameSync(temporal, this.file);
      try {
        fs.chmodSync(this.file, 0o600);
      } catch {
        /* Windows puede ignorar el modo */
      }
    } catch {
      try {
        fs.rmSync(temporal, { force: true });
      } catch {
        /* limpieza best-effort */
      }
      throw fallo("no_guardado");
    }
  }

  escribirEntradas(nuevas) {
    const anteriores = this.entradas;
    this.entradas = nuevas;
    try {
      this.guardar();
    } catch (error) {
      this.entradas = anteriores;
      throw error;
    }
  }

  list() {
    if (!this.estaDesbloqueada()) return [];
    return this.entradas.map((entrada) => ({
      id: entrada.id,
      name: entrada.name,
      origin: entrada.origin,
      username: entrada.username,
      tieneTotp: Boolean(entrada.totp),
    }));
  }

  diagnosticoHygiene() {
    if (!this.estaDesbloqueada()) return [];
    const { diagnosticarHygiene } = require("./password-hygiene");
    return diagnosticarHygiene(this.entradas);
  }

  obtener(id) {
    if (!this.estaDesbloqueada()) return null;
    const entrada = this.entradas.find((item) => item.id === id);
    return entrada ? { ...entrada } : null;
  }

  save(input) {
    exigirDesbloqueada(this);
    const normal = normalizarEntrada(input);
    if (!normal) throw fallo("incompleto");
    const entrada = { id: idNuevo(), ...normal.entrada };
    this.escribirEntradas([...this.entradas, entrada]);
    return { ok: true, id: entrada.id };
  }

  remove(id) {
    exigirDesbloqueada(this);
    const nuevas = this.entradas.filter((entrada) => entrada.id !== id);
    if (nuevas.length === this.entradas.length) return false;
    this.escribirEntradas(nuevas);
    return true;
  }

  /** Importa entradas ya normalizadas; dedupe exacto por sitio+usuario+password. */
  importar(entradas = []) {
    exigirDesbloqueada(this);
    const nuevas = [...this.entradas];
    const huellas = new Set(this.entradas.map(huellaEntrada));
    let importadas = 0;
    let omitidas = 0;
    let invalidas = 0;
    let totpInvalidos = 0;
    for (const cruda of entradas) {
      const normal = normalizarEntrada(cruda, { permitirTotpInvalido: true });
      if (!normal) {
        invalidas += 1;
        continue;
      }
      if (normal.totpInvalido) totpInvalidos += 1;
      const huella = huellaEntrada(normal.entrada);
      if (huellas.has(huella)) {
        omitidas += 1;
        continue;
      }
      huellas.add(huella);
      nuevas.push({ id: idNuevo(), ...normal.entrada });
      importadas += 1;
    }
    if (importadas) this.escribirEntradas(nuevas);
    return { importadas, omitidas, invalidas, totpInvalidos };
  }

  exportarCSV(formato = "chrome") {
    exigirDesbloqueada(this);
    return exportarCSV(this.entradas, formato);
  }

  exportarCifrado() {
    exigirDesbloqueada(this);
    const payload = JSON.stringify({ version: 1, entradas: this.entradas });
    const sobre = cifrarConClave(this.key, payload, aadExportacion(this.kdf));
    return JSON.stringify({
      version: 1,
      tipo: "barry-vault-export",
      exportado: new Date(this.now()).toISOString(),
      kdf: this.kdf,
      cifrado: sobre,
    }, null, 2);
  }

  importarCifrado(texto, password) {
    exigirDesbloqueada(this);
    let raw;
    try {
      raw = JSON.parse(String(texto ?? ""));
    } catch {
      throw fallo("archivo_invalido");
    }
    if (raw?.tipo !== "barry-vault-export" || Number(raw?.version) !== 1) {
      throw fallo("archivo_invalido");
    }
    let kdf;
    try {
      kdf = normalizarKdf(raw.kdf);
    } catch {
      throw fallo("archivo_invalido");
    }
    let clave;
    try {
      clave = derivarClave(validarMaestra(password), kdf);
    } catch (error) {
      if (error?.code === "maestra_corta" || error?.code === "maestra_larga") throw error;
      throw fallo("archivo_invalido");
    }
    let plano;
    try {
      plano = descifrarConClave(clave, raw.cifrado, aadExportacion(kdf));
    } catch {
      clave.fill(0);
      throw fallo("clave_incorrecta");
    }
    clave.fill(0);
    let payload;
    try {
      payload = JSON.parse(plano);
    } catch {
      throw fallo("archivo_invalido");
    }
    if (!Array.isArray(payload?.entradas)) throw fallo("archivo_invalido");
    return { ...this.importar(payload.entradas), entradasArchivo: payload.entradas.length };
  }

  migrarLegado() {
    exigirDesbloqueada(this);
    const legado = this.leerLegado();
    if (!legado.total) return { importadas: 0, omitidas: 0, invalidas: 0, totpInvalidos: 0, fallidas: 0, total: 0 };
    const resumen = this.importar(legado.entradas);
    if (legado.fallidas === 0 && resumen.invalidas === 0) this.renombrarLegado();
    return { ...resumen, fallidas: legado.fallidas, total: legado.total };
  }

  renombrarLegado() {
    if (!this.legacyFile) return false;
    try {
      const destino = `${this.legacyFile}.migrado-${Date.now()}`;
      fs.renameSync(this.legacyFile, destino);
      return true;
    } catch {
      return false;
    }
  }

  codigoTOTP(id) {
    exigirDesbloqueada(this);
    const entrada = this.entradas.find((item) => item.id === id);
    if (!entrada) throw fallo("no_encontrada");
    if (!entrada.totp) throw fallo("sin_totp");
    const parsed = parsearOtpauth(entrada.totp);
    const ahora = this.now();
    const codigo = generarTOTP(parsed.secreto, {
      timestamp: ahora,
      digitos: parsed.digitos,
      periodo: parsed.periodo,
      algoritmo: parsed.algoritmo,
    });
    return {
      code: codigo,
      restantes: segundosRestantes(parsed.periodo, ahora),
      periodo: parsed.periodo,
      digitos: parsed.digitos,
    };
  }
}

// ── Generador de contraseñas fuertes (crypto.randomInt, sin sesgo) ──────────
const CARACTERES = {
  minusculas: "abcdefghijkmnopqrstuvwxyz",   // sin l
  mayusculas: "ABCDEFGHJKLMNPQRSTUVWXYZ",    // sin I/O
  digitos: "23456789",                        // sin 0/1
  simbolos: "!@#$%^&*()-_=+[]{};:,.<>?",
};

function generarContrasena(opts = {}) {
  const longitud = Math.min(64, Math.max(8, Number(opts.longitud) || 16));
  const conSimbolos = opts.simbolos !== false;
  const uno = (s) => s[crypto.randomInt(s.length)];
  const obligatorios = [
    uno(CARACTERES.minusculas),
    uno(CARACTERES.mayusculas),
    uno(CARACTERES.digitos),
    ...(conSimbolos ? [uno(CARACTERES.simbolos)] : []),
  ];
  const pool = CARACTERES.minusculas + CARACTERES.mayusculas + CARACTERES.digitos + (conSimbolos ? CARACTERES.simbolos : "");
  const resto = Array.from({ length: Math.max(0, longitud - obligatorios.length) }, () => uno(pool));
  const todos = [...obligatorios, ...resto];
  // Fisher-Yates con crypto.randomInt (uniforme).
  for (let i = todos.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [todos[i], todos[j]] = [todos[j], todos[i]];
  }
  return todos.join("");
}

function fortalezaContrasena(password) {
  const p = String(password || "");
  const clases = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((re) => re.test(p)).length;
  const bits = Math.round(p.length * Math.log2(clases >= 3 ? 72 : 62));
  if (bits >= 100) return "muy fuerte";
  if (bits >= 70) return "fuerte";
  if (bits >= 50) return "media";
  return "débil";
}

module.exports = {
  PasswordVault,
  VaultError,
  MIN_MAESTRA,
  MAX_MAESTRA,
  LOCK_MS_DEFECTO,
  normalizarTotp,
  importarCSV,
  generarContrasena,
  fortalezaContrasena,
};
