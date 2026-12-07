"use strict";

/**
 * Catálogo remoto de extensiones: validación de entradas, compatibilidad con
 * el runtime, descarga acotada, verificación sha256 + firma Ed25519 e
 * instalación/actualización con el mismo ExtensionInstaller que el ZIP local.
 * Fail-closed: sin firma válida de una clave confiable no se instala nada.
 */

const { PATRON_VERSION } = require("./manifest");
const { PATRON_ID } = require("./store");
const { idParaManifest } = require("./installer");
const { sha256Hex, verificarFirma, ALG, PATRON_SHA256, PATRON_KEY_ID } = require("./signing");
const { compararVersiones } = require("./version");
const { CLAVES_CONFIABLES } = require("./trusted-keys");

const MAX_ZIP = 20 * 1024 * 1024;

class RemoteError extends Error {
  constructor(codigo, mensaje) {
    super(mensaje || codigo);
    this.codigo = codigo;
  }
}

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

/** Normaliza una entrada del catálogo; devuelve null si no cumple el contrato v1. */
function normalizarEntrada(e) {
  if (!e || typeof e !== "object") return null;
  const id = str(e.id, 80);
  const version = str(e.version, 30);
  const pkg = e.paquete || {};
  const firma = e.firma || {};
  const rt = e.runtime || {};
  if (!PATRON_ID.test(id) || !PATRON_VERSION.test(version)) return null;
  if (!PATRON_SHA256.test(str(pkg.sha256, 64))) return null;
  if (!Number.isInteger(pkg.size) || pkg.size <= 0 || pkg.size > MAX_ZIP) return null;
  if (typeof pkg.url !== "string" || !pkg.url) return null;
  if (firma.alg !== ALG || !PATRON_KEY_ID.test(str(firma.keyId, 64)) || typeof firma.valor !== "string") return null;
  if (!PATRON_VERSION.test(str(rt.min, 30))) return null;
  if (rt.max != null && !PATRON_VERSION.test(str(rt.max, 30))) return null;
  return {
    id,
    nombre: str(e.nombre, 80),
    descripcion: str(e.descripcion, 240),
    version,
    autor: str(e.autor, 60),
    permisos: Array.isArray(e.permisos) ? e.permisos.filter((p) => typeof p === "string").slice(0, 20) : [],
    runtime: { min: rt.min, max: rt.max ?? "" },
    paquete: { url: pkg.url, sha256: pkg.sha256, size: pkg.size },
    firma: { alg: ALG, keyId: firma.keyId, valor: firma.valor },
  };
}

function compatible(entrada, versionApp) {
  const min = compararVersiones(versionApp, entrada.runtime.min);
  if (min === null || min < 0) return false;
  if (entrada.runtime.max) {
    const max = compararVersiones(versionApp, entrada.runtime.max);
    if (max === null || max > 0) return false;
  }
  return true;
}

/** Estado de una entrada respecto a lo instalado: instalar | actualizar | al_dia | incompatible. */
function estadoEntrada(entrada, instalada, versionApp) {
  if (!compatible(entrada, versionApp)) return "incompatible";
  if (!instalada) return "instalar";
  const cmp = compararVersiones(entrada.version, instalada.version);
  return cmp !== null && cmp > 0 ? "actualizar" : "al_dia";
}

function resolverUrl(base, url) {
  let u;
  try {
    u = new URL(url, base.endsWith("/") ? base : `${base}/`);
  } catch {
    throw new RemoteError("url_invalida");
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) {
    throw new RemoteError("url_no_https", "El paquete debe servirse por HTTPS.");
  }
  if (u.username || u.password) throw new RemoteError("url_invalida");
  return u.toString();
}

function verificarPaquete(entrada, buffer, claves = CLAVES_CONFIABLES) {
  if (buffer.length !== entrada.paquete.size) throw new RemoteError("tamano_no_coincide");
  if (sha256Hex(buffer) !== entrada.paquete.sha256) throw new RemoteError("hash_no_coincide");
  const pem = claves[entrada.firma.keyId];
  if (!pem) throw new RemoteError("clave_no_confiable", "El paquete está firmado por un editor no confiable.");
  const ok = verificarFirma(
    { id: entrada.id, version: entrada.version, sha256: entrada.paquete.sha256, size: entrada.paquete.size, runtimeMin: entrada.runtime.min, runtimeMax: entrada.runtime.max },
    entrada.firma.valor,
    pem,
  );
  if (!ok) throw new RemoteError("firma_invalida", "La firma del paquete no es válida.");
}

async function descargar(url, { fetchImpl = fetch, timeoutMs = 15000, max = MAX_ZIP } = {}) {
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "error" });
  if (!r.ok) throw new RemoteError("descarga_fallida", `HTTP ${r.status}`);
  const declarado = Number(r.headers?.get?.("content-length") || 0);
  if (declarado > max) throw new RemoteError("paquete_grande");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > max) throw new RemoteError("paquete_grande");
  return buf;
}

/**
 * Instala o actualiza desde el catálogo. `instalador.instalarDesdeZip` valida el
 * ZIP con todos los límites locales; después se exige que el manifest real
 * coincida con id/versión firmados (evita ZIP firmado con otro contenido).
 */
async function instalarDesdeCatalogo(entradaCruda, { base, instalador, store, versionApp, claves, fetchImpl }) {
  const entrada = normalizarEntrada(entradaCruda);
  if (!entrada) throw new RemoteError("entrada_invalida");
  const instalada = store.get(entrada.id);
  const estado = estadoEntrada(entrada, instalada, versionApp);
  if (estado === "incompatible") throw new RemoteError("incompatible", "Requiere otra versión de Juxy.");
  if (estado === "al_dia") throw new RemoteError("al_dia", "Ya tienes esta versión o una más reciente.");
  const buffer = await descargar(resolverUrl(base, entrada.paquete.url), { fetchImpl });
  verificarPaquete(entrada, buffer, claves);
  const { manifest } = instalador.leerManifestDeZip(buffer);
  if (idParaManifest(manifest) !== entrada.id || manifest.version !== entrada.version) {
    throw new RemoteError("manifest_no_coincide", "El contenido no coincide con lo firmado.");
  }
  const registro = instalador.instalarDesdeZip(buffer, { source: "zip" });
  return { registro, estado };
}

module.exports = { RemoteError, normalizarEntrada, compatible, estadoEntrada, resolverUrl, verificarPaquete, descargar, instalarDesdeCatalogo, MAX_ZIP };
