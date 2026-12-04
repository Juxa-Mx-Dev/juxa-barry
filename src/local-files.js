"use strict";

/**
 * Conector de archivos locales de Barry Native.
 *
 * - Solo lee carpetas que el usuario conecta explícitamente (consentimiento
 *   por carpeta) y persiste la raíz en `userData/local-files.json`.
 * - Lista y lee únicamente archivos de texto, con topes de profundidad,
 *   entradas y bytes. No sigue symlinks ni permite salir de la raíz.
 * - No sube nada: este módulo no importa red ni conoce el backend.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_RAICES = 50;
const MAX_ARCHIVOS = 500;
const MAX_ENTRADAS_VISITADAS = 5_000;
const MAX_PROFUNDIDAD = 6;
const MAX_BYTES_LECTURA = 512 * 1024;
const MAX_BYTES_DURO = 4 * 1024 * 1024;

const EXTENSIONES_TEXTO = new Set([
  ".txt", ".md", ".markdown", ".mdx", ".json", ".jsonl", ".ndjson",
  ".js", ".cjs", ".mjs", ".jsx", ".ts", ".tsx", ".mts", ".cts",
  ".css", ".scss", ".sass", ".less",
  ".html", ".htm", ".xml", ".svg", ".csv", ".tsv", ".log",
  ".yml", ".yaml", ".toml", ".ini", ".cfg", ".conf",
  ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat",
  ".py", ".rb", ".go", ".rs", ".java", ".kt", ".swift", ".c", ".h",
  ".cpp", ".hpp", ".cs", ".php", ".lua", ".sql", ".graphql", ".gql",
  ".tex", ".rst", ".adoc",
]);

const NOMBRES_TEXTO = new Set([
  "readme", "license", "licence", "notice", "changelog", "authors",
  "contributing", "makefile", "dockerfile", "procfile", "gemfile",
  "rakefile", "justfile", "cmakelists.txt", ".gitignore", ".gitattributes",
  ".editorconfig", ".dockerignore", ".npmignore",
]);

// Nunca se leen credenciales ni bases binarias, aunque estén en una carpeta conectada.
const PATRONES_SENSIBLES = [
  /^\.env(?:\.|$)/i,
  /^\.(?:npmrc|netrc|pgpass)$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.|$)/i,
  /\.(?:pem|key|p12|pfx|jks|keystore|sqlite|sqlite3|db|mdb)$/i,
];

function esNombreSensible(nombre) {
  const base = path.basename(String(nombre || ""));
  return PATRONES_SENSIBLES.some((patron) => patron.test(base));
}

function esTextoPorNombre(nombre) {
  const base = path.basename(String(nombre || "")).toLowerCase();
  if (!base || esNombreSensible(base)) return false;
  if (NOMBRES_TEXTO.has(base)) return true;
  return EXTENSIONES_TEXTO.has(path.extname(base));
}

function claveRuta(ruta) {
  const normalizada = path.resolve(String(ruta || ""));
  return process.platform === "win32" ? normalizada.toLowerCase() : normalizada;
}

function recortar(texto, max = 120) {
  const limpio = String(texto || "").replace(/\s+/g, " ").trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, Math.max(0, max - 1))}…`;
}

function limitarEntero(valor, defecto, minimo, maximo) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return defecto;
  return Math.max(minimo, Math.min(maximo, Math.floor(numero)));
}

function publicarRaiz(raiz) {
  return {
    id: raiz.id,
    path: raiz.path,
    label: raiz.label,
    consentAt: raiz.consentAt,
  };
}

function resolverDentroDeRaiz(raiz, relativo) {
  const rel = String(relativo || "").replace(/\\/g, "/");
  if (!rel || rel.includes("\0")) throw new Error("ruta_invalida");
  if (path.isAbsolute(rel) || /^[a-zA-Z]:\//.test(rel)) throw new Error("ruta_invalida");
  if (rel.split("/").some((parte) => parte === ".." || parte === "")) {
    throw new Error("ruta_invalida");
  }
  const raizReal = fs.realpathSync(raiz.path);
  const objetivo = path.resolve(raizReal, rel);
  if (objetivo !== raizReal && !objetivo.startsWith(`${raizReal}${path.sep}`)) {
    throw new Error("fuera_de_raiz");
  }
  let real;
  try {
    real = fs.realpathSync(objetivo);
  } catch {
    throw new Error("no_existe");
  }
  if (real !== raizReal && !real.startsWith(`${raizReal}${path.sep}`)) {
    throw new Error("fuera_de_raiz");
  }
  return real;
}

class LocalFilesStore {
  constructor(filePath) {
    if (!filePath) throw new Error("LocalFilesStore requiere un filePath");
    this.filePath = filePath;
    this.roots = [];
    this.cargar();
  }

  cargar() {
    try {
      const crudo = fs.readFileSync(this.filePath, "utf8");
      const data = JSON.parse(crudo);
      const lista = Array.isArray(data) ? data : Array.isArray(data?.roots) ? data.roots : [];
      this.roots = this.sanitizar(lista);
    } catch (error) {
      if (error?.code !== "ENOENT") this.apartarCorrupto();
      this.roots = [];
    }
  }

  sanitizar(lista) {
    const salida = [];
    const vistas = new Set();
    for (const item of lista) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const ruta = typeof item.path === "string" ? item.path.trim() : "";
      if (!id || !ruta || !path.isAbsolute(ruta)) continue;
      const clave = claveRuta(ruta);
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      const consentAt = Number.isNaN(Date.parse(item.consentAt))
        ? new Date(0).toISOString()
        : new Date(item.consentAt).toISOString();
      salida.push({
        id: id.slice(0, 80),
        path: ruta,
        label: recortar(item.label || path.basename(ruta), 80),
        consentAt,
      });
      if (salida.length >= MAX_RAICES) break;
    }
    return salida;
  }

  apartarCorrupto() {
    try {
      fs.renameSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      /* preferencias best-effort */
    }
  }

  persistir() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporal = `${this.filePath}.tmp`;
      fs.writeFileSync(
        temporal,
        JSON.stringify({ version: 1, roots: this.roots }, null, 2),
        "utf8",
      );
      fs.renameSync(temporal, this.filePath);
    } catch {
      /* la lectura local no se bloquea por un fallo de persistencia */
    }
  }

  /**
   * Otorga consentimiento para una carpeta. Debe existir y ser un directorio.
   * @returns {{id: string, path: string, label: string, consentAt: string}}
   */
  grant(ruta, { label = "", now = Date.now() } = {}) {
    const absoluta = path.resolve(String(ruta || ""));
    if (!String(ruta || "").trim() || !path.isAbsolute(String(ruta))) {
      throw new Error("ruta_invalida");
    }
    let real;
    try {
      real = fs.realpathSync(absoluta);
      if (!fs.statSync(real).isDirectory()) throw new Error("no_es_carpeta");
    } catch (error) {
      if (error?.message === "no_es_carpeta") throw error;
      throw new Error("no_existe");
    }
    const clave = claveRuta(real);
    const existente = this.roots.find((item) => claveRuta(item.path) === clave);
    if (existente) return publicarRaiz(existente);
    if (this.roots.length >= MAX_RAICES) throw new Error("limite_raices");
    const raiz = {
      id: `lf_${crypto.randomUUID?.() || crypto.randomBytes(16).toString("hex")}`,
      path: real,
      label: recortar(label || path.basename(real) || real, 80),
      consentAt: new Date(now).toISOString(),
    };
    this.roots.push(raiz);
    this.persistir();
    return publicarRaiz(raiz);
  }

  revoke(idOrPath) {
    const clave = claveRuta(idOrPath);
    const antes = this.roots.length;
    this.roots = this.roots.filter(
      (item) => item.id !== idOrPath && claveRuta(item.path) !== clave,
    );
    if (this.roots.length === antes) return false;
    this.persistir();
    return true;
  }

  listRoots() {
    return this.roots.map(publicarRaiz);
  }

  raiz(id) {
    const raiz = this.roots.find((item) => item.id === String(id || ""));
    if (!raiz) throw new Error("raiz_no_conectada");
    return raiz;
  }

  /**
   * Lista archivos de texto dentro de una raíz conectada.
   * Devuelve rutas relativas con separador `/`.
   */
  listFiles(id, { limit = 200, maxDepth = 3 } = {}) {
    const raiz = this.raiz(id);
    const tope = limitarEntero(limit, 200, 1, MAX_ARCHIVOS);
    const profundidad = limitarEntero(maxDepth, 3, 0, MAX_PROFUNDIDAD);
    const raizReal = fs.realpathSync(raiz.path);
    const pendientes = [{ abs: raizReal, rel: "", depth: 0 }];
    const archivos = [];
    let visitadas = 0;
    let truncado = false;

    while (pendientes.length > 0) {
      if (archivos.length >= tope || visitadas >= MAX_ENTRADAS_VISITADAS) {
        truncado = true;
        break;
      }
      const actual = pendientes.shift();
      visitadas += 1;
      let entradas;
      try {
        entradas = fs.readdirSync(actual.abs, { withFileTypes: true });
      } catch {
        continue;
      }
      entradas.sort((a, b) => a.name.localeCompare(b.name, "es"));
      for (const entrada of entradas) {
        if (archivos.length >= tope || visitadas >= MAX_ENTRADAS_VISITADAS) {
          truncado = true;
          break;
        }
        if (entrada.isSymbolicLink()) continue;
        const abs = path.join(actual.abs, entrada.name);
        const rel = actual.rel ? `${actual.rel}/${entrada.name}` : entrada.name;
        if (entrada.isDirectory()) {
          if (actual.depth < profundidad) {
            pendientes.push({ abs, rel, depth: actual.depth + 1 });
          }
          continue;
        }
        if (!entrada.isFile()) continue;
        if (!esTextoPorNombre(entrada.name)) continue;
        let size = null;
        try {
          size = fs.statSync(abs).size;
        } catch {
          continue;
        }
        archivos.push({
          path: rel,
          name: entrada.name,
          size,
          extension: path.extname(entrada.name).toLowerCase() || null,
        });
        visitadas += 1;
      }
    }

    return {
      root: publicarRaiz(raiz),
      files: archivos,
      truncated: truncado,
    };
  }

  /**
   * Lee un archivo de texto acotado. Devuelve `{content, size, truncated}`.
   * Rechaza binarios, archivos sensibles, symlinks y rutas fuera de la raíz.
   */
  readText(id, relativo, { maxBytes = MAX_BYTES_LECTURA } = {}) {
    const raiz = this.raiz(id);
    const real = resolverDentroDeRaiz(raiz, relativo);
    let stat;
    try {
      stat = fs.statSync(real);
    } catch {
      throw new Error("no_existe");
    }
    if (!stat.isFile()) throw new Error("no_es_archivo");
    if (!esTextoPorNombre(path.basename(real))) throw new Error("no_texto");
    const tope = limitarEntero(maxBytes, MAX_BYTES_LECTURA, 1, MAX_BYTES_DURO);
    const fd = fs.openSync(real, "r");
    try {
      const buffer = Buffer.alloc(tope + 1);
      const leidos = fs.readSync(fd, buffer, 0, tope + 1, 0);
      const truncado = stat.size > tope || leidos > tope;
      const contenido = buffer.subarray(0, Math.min(leidos, tope));
      if (contenido.includes(0)) throw new Error("binario");
      return {
        rootId: raiz.id,
        path: String(relativo).replace(/\\/g, "/"),
        size: stat.size,
        bytes: contenido.length,
        truncated: truncado,
        content: contenido.toString("utf8"),
      };
    } finally {
      fs.closeSync(fd);
    }
  }
}

module.exports = {
  LocalFilesStore,
  esTextoPorNombre,
  esNombreSensible,
  MAX_BYTES_LECTURA,
  MAX_ARCHIVOS,
};
