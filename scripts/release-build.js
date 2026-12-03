#!/usr/bin/env node
"use strict";

/**
 * Build de release de Barry Native.
 *
 * - macOS: dmg + zip. Windows: NSIS x64.
 * - `--publish never` siempre: este script no sube nada ni crea GitHub Releases.
 * - Si BARRY_UPDATE_FEED está definido, agrega el provider `generic` para que
 *   electron-builder escriba `latest-mac.yml` / `latest.yml` junto a los
 *   artefactos. Nunca hay fallback a GitHub.
 * - `--unsigned` es explícito: elimina las credenciales CSC_* del proceso y
 *   desactiva notarización (macOS) o firma (Windows).
 */

const path = require("node:path");
const { normalizarFeed } = require("../src/update-manager");

const VARIABLES_CSC = [
  "CSC_LINK",
  "CSC_KEY_PASSWORD",
  "CSC_NAME",
  "WIN_CSC_LINK",
  "WIN_CSC_KEY_PASSWORD",
];

function parseArgs(argv) {
  let platform = null;
  let unsigned = false;
  let signed = false;

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") return { help: true, platform: null, unsigned };
    if (arg === "--mac" || arg === "--macos") {
      platform = "mac";
      continue;
    }
    if (arg === "--win" || arg === "--windows") {
      platform = "win";
      continue;
    }
    if (arg === "--unsigned") {
      unsigned = true;
      continue;
    }
    if (arg === "--signed") {
      signed = true;
      continue;
    }
    throw new Error(`Argumento desconocido: ${arg}`);
  }

  if (!platform) throw new Error("Falta --mac o --win");
  if (unsigned && signed) throw new Error("--signed y --unsigned son mutuamente excluyentes");
  return { help: false, platform, unsigned };
}

function ayuda() {
  return [
    "Uso: node scripts/release-build.js --mac|--win [--signed|--unsigned]",
    "",
    "  BARRY_UPDATE_FEED=https://...  genera latest-mac.yml / latest.yml (provider generic).",
    "  --unsigned                     build sin firma ni notarización, explícito.",
  ].join("\n");
}

function construirConfig({ platform, unsigned, feed }) {
  const config = {};
  if (feed) {
    config.publish = [{ provider: "generic", url: feed }];
  }
  if (unsigned && platform === "mac") {
    config.mac = { notarize: false };
  }
  if (unsigned && platform === "win") {
    config.win = { signExecutable: false };
  }
  return config;
}

function preparar({ platform, unsigned = false, env = {} } = {}) {
  if (platform !== "mac" && platform !== "win") {
    throw new Error("Plataforma inválida: usa mac o win");
  }
  const crudo =
    typeof env?.BARRY_UPDATE_FEED === "string" ? env.BARRY_UPDATE_FEED.trim() : "";
  const feed = crudo ? normalizarFeed(crudo) : null;
  if (crudo && !feed) {
    throw new Error(
      "BARRY_UPDATE_FEED inválido: usa https:// (o http:// en loopback) sin credenciales.",
    );
  }

  const warnings = [];
  if (!feed) {
    warnings.push(
      "BARRY_UPDATE_FEED no está definido: se generan artefactos sin latest-mac.yml/latest.yml; el updater no podrá usarlos y no se consulta GitHub.",
    );
  }
  if (unsigned) {
    warnings.push(
      "MODO UNSIGNED EXPLÍCITO: no se firmará ni notarizará; los artefactos no son aptos para distribución sin advertencias del sistema.",
    );
  }

  return {
    feed,
    warnings,
    config: construirConfig({ platform, unsigned, feed }),
  };
}

function crearTargets(platform) {
  // Carga diferida para que los tests del preflight no inicialicen el builder.
  const { Platform, Arch } = require("electron-builder");
  if (platform === "win") {
    return Platform.WINDOWS.createTarget(["nsis"], Arch.x64);
  }
  return Platform.MAC.createTarget(["dmg", "zip"]);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(ayuda());
    return;
  }

  const preparado = preparar({
    platform: args.platform,
    unsigned: args.unsigned,
    env: process.env,
  });
  for (const warning of preparado.warnings) console.warn(`[release] ${warning}`);
  if (preparado.feed) {
    console.log(`[release] Feed propio para metadata: ${preparado.feed}`);
  }

  if (args.unsigned) {
    for (const nombre of VARIABLES_CSC) delete process.env[nombre];
    process.env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
  }

  const { build } = require("electron-builder");
  await build({
    projectDir: path.resolve(__dirname, ".."),
    targets: crearTargets(args.platform),
    publish: "never",
    config: preparado.config,
  });
  console.log(
    `[release] Build ${args.platform} terminado en release/ (publish never; sin GitHub Release).`,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[release] ${error?.message || error}`);
    process.exitCode = 1;
  });
}

module.exports = {
  parseArgs,
  construirConfig,
  preparar,
  crearTargets,
  ayuda,
};
