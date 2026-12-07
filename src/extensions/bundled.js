"use strict";

/**
 * Catálogo "bundled" de extensiones propias de Juxy (nativas, incluidas en la
 * app). Son paquetes reales con manifest + content scripts aislados; se instalan
 * localmente con el mismo `ExtensionInstaller` que una carpeta/ZIP. No se
 * inventan paquetes remotos: si el directorio no existe o un manifest es
 * inválido, se omite sin fallar el navegador.
 */

const fs = require("node:fs");
const path = require("node:path");
const { validarManifest } = require("./manifest");
const { idParaManifest } = require("./installer");

const BUNDLED_DIR = path.join(__dirname, "bundled");

function listarBundled() {
  let slugs = [];
  try {
    slugs = fs
      .readdirSync(BUNDLED_DIR, { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory())
      .map((entrada) => entrada.name);
  } catch {
    return [];
  }
  const salida = [];
  for (const slug of slugs) {
    const dir = path.join(BUNDLED_DIR, slug);
    try {
      const crudo = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
      const resultado = validarManifest(crudo);
      if (!resultado.ok) continue;
      const manifest = resultado.manifest;
      salida.push({
        slug,
        dir,
        id: idParaManifest(manifest),
        name: manifest.name,
        description: manifest.description,
        version: manifest.version,
      });
    } catch {
      /* extensión bundled inválida: se omite sin romper el catálogo */
    }
  }
  return salida.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

module.exports = { BUNDLED_DIR, listarBundled };
