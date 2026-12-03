#!/usr/bin/env node
"use strict";

/**
 * Preflight de firma y notarización de Barry Native.
 *
 * Reglas:
 * - El modo firmado es el predeterminado y es fail-closed: si falta cualquier
 *   variable requerida, el script falla con la lista exacta de nombres.
 * - El modo unsigned debe pedirse explícitamente con `--unsigned`; nunca se
 *   degrada en silencio.
 * - Los valores de los secretos no se imprimen: solo se reporta su presencia.
 * - No inventa certificados ni notarización. Sin credenciales no hay firma.
 */

const fs = require("node:fs");
const path = require("node:path");

const GRUPO_APPLE_ID = ["APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"];
const GRUPO_APPLE_API = ["APPLE_API_KEY", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"];
const VARIABLES_FIRMA = [
  "CSC_LINK",
  "CSC_KEY_PASSWORD",
  "CSC_NAME",
  "WIN_CSC_LINK",
  "WIN_CSC_KEY_PASSWORD",
];

function presente(env, nombre) {
  return typeof env?.[nombre] === "string" && env[nombre].trim() !== "";
}

function faltantesDeGrupo(env, grupo) {
  return grupo.filter((nombre) => !presente(env, nombre));
}

function grupoNotarizacion(env) {
  const hayApi = GRUPO_APPLE_API.some((nombre) => presente(env, nombre));
  if (hayApi) {
    return {
      nombre: "APPLE_API_KEY",
      faltantes: faltantesDeGrupo(env, GRUPO_APPLE_API),
      alternativas: [],
    };
  }
  const hayAppleId = GRUPO_APPLE_ID.some((nombre) => presente(env, nombre));
  if (!hayAppleId && presente(env, "APPLE_KEYCHAIN_PROFILE")) {
    return { nombre: "APPLE_KEYCHAIN_PROFILE", faltantes: [], alternativas: [] };
  }
  return {
    nombre: "APPLE_ID",
    faltantes: faltantesDeGrupo(env, GRUPO_APPLE_ID),
    alternativas: [
      "APPLE_API_KEY + APPLE_API_KEY_ID + APPLE_API_ISSUER",
      "APPLE_KEYCHAIN_PROFILE",
    ],
  };
}

function faltantesFirma(env, platform) {
  // CSC_NAME usa una identidad ya instalada en el keychain; electron-builder la
  // valida durante el build. En CI se espera CSC_LINK (p12) + contraseña.
  if (presente(env, "CSC_NAME")) return [];
  if (platform === "win") {
    const hayLink = presente(env, "WIN_CSC_LINK") || presente(env, "CSC_LINK");
    const hayPassword =
      presente(env, "WIN_CSC_KEY_PASSWORD") || presente(env, "CSC_KEY_PASSWORD");
    const faltantes = [];
    if (!hayLink) faltantes.push("CSC_LINK");
    if (!hayPassword) faltantes.push("CSC_KEY_PASSWORD");
    return faltantes;
  }
  return ["CSC_LINK", "CSC_KEY_PASSWORD"].filter((nombre) => !presente(env, nombre));
}

function esquemasProtocolo(config) {
  const protocols = config?.protocols;
  const lista = Array.isArray(protocols) ? protocols : protocols ? [protocols] : [];
  return lista.flatMap((protocolo) =>
    Array.isArray(protocolo?.schemes) ? protocolo.schemes : [],
  );
}

/**
 * Evalúa el preflight sin tocar el entorno ni el disco.
 *
 * @param {{
 *   platform: "mac" | "win",
 *   mode: "signed" | "unsigned",
 *   env?: Record<string, string | undefined>,
 *   entitlementsExists?: boolean,
 *   config?: object,
 * }} opciones
 */
function evaluarPreflight({
  platform,
  mode,
  env = {},
  entitlementsExists = true,
  config = {},
} = {}) {
  if (platform !== "mac" && platform !== "win") {
    throw new Error("Plataforma inválida: usa mac o win");
  }
  if (mode !== "signed" && mode !== "unsigned") {
    throw new Error("Modo inválido: usa signed o unsigned");
  }

  const missing = [];
  const errors = [];
  const warnings = [];

  if (mode === "unsigned") {
    warnings.push(
      "MODO UNSIGNED EXPLÍCITO: no se firmará ni notarizará; macOS mostrará Gatekeeper y Windows SmartScreen como no verificados.",
    );
  } else {
    missing.push(...faltantesFirma(env, platform));
    if (platform === "mac") {
      const notarizacion = grupoNotarizacion(env);
      missing.push(...notarizacion.faltantes);
      if (!entitlementsExists) {
        errors.push(
          "Falta build/entitlements.mac.plist: la notarización con hardened runtime no puede completarse.",
        );
      }
      if (config?.mac?.notarize === false) {
        errors.push(
          "build.mac.notarize está en false: el modo firmado exige notarización.",
        );
      }
    }
  }

  if (!esquemasProtocolo(config).includes("juxa")) {
    errors.push(
      "build.protocols debe declarar el esquema juxa:// (CFBundleURLTypes en macOS y registro en Windows).",
    );
  }

  const missingUnicos = [...new Set(missing)];
  return {
    ok: missingUnicos.length === 0 && errors.length === 0,
    platform,
    mode,
    missing: missingUnicos,
    errors,
    warnings,
    notas:
      platform === "win"
        ? ["Se aceptan WIN_CSC_LINK/WIN_CSC_KEY_PASSWORD como alias de CSC_LINK/CSC_KEY_PASSWORD."]
        : [],
  };
}

function parseArgs(argv) {
  let platform = null;
  let mode = "signed";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      return { help: true, platform: null, mode };
    }
    if (arg === "--signed") {
      mode = "signed";
      continue;
    }
    if (arg === "--unsigned") {
      mode = "unsigned";
      continue;
    }
    if (arg === "--platform") {
      platform = argv[i + 1] || null;
      i += 1;
      continue;
    }
    if (arg.startsWith("--platform=")) {
      platform = arg.slice("--platform=".length);
      continue;
    }
    throw new Error(`Argumento desconocido: ${arg}`);
  }

  if (!platform) throw new Error("Falta --platform mac|win");
  if (platform !== "mac" && platform !== "win") {
    throw new Error(`Plataforma inválida: ${platform}`);
  }
  return { help: false, platform, mode };
}

function ayuda() {
  return [
    "Uso: node scripts/preflight-signing.js --platform mac|win [--signed|--unsigned]",
    "",
    "  --signed    (predeterminado) exige CSC_* y APPLE_*; falla con la lista exacta.",
    "  --unsigned  modo sin firma explícito; no exige certificados.",
  ].join("\n");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(ayuda());
    return;
  }

  const raiz = path.resolve(__dirname, "..");
  const paquete = JSON.parse(fs.readFileSync(path.join(raiz, "package.json"), "utf8"));
  const entitlements = path.join(raiz, "build", "entitlements.mac.plist");
  const resultado = evaluarPreflight({
    platform: args.platform,
    mode: args.mode,
    env: process.env,
    entitlementsExists: fs.existsSync(entitlements),
    config: paquete.build || {},
  });

  for (const warning of resultado.warnings) console.warn(`[preflight] ${warning}`);
  for (const nota of resultado.notas) console.log(`[preflight] ${nota}`);

  console.log(
    `[preflight] plataforma=${resultado.platform} modo=${resultado.mode} resultado=${resultado.ok ? "OK" : "FALLA"}`,
  );

  if (resultado.missing.length > 0) {
    console.error(
      `[preflight] Faltan ${resultado.missing.length} variable(s) de firma/notarización:`,
    );
    for (const nombre of resultado.missing) console.error(`  - ${nombre}`);
    if (args.platform === "mac") {
      console.error(
        "[preflight] Alternativas de notarización: APPLE_API_KEY + APPLE_API_KEY_ID + APPLE_API_ISSUER, o APPLE_KEYCHAIN_PROFILE.",
      );
    }
  }

  for (const error of resultado.errors) console.error(`[preflight] ERROR: ${error}`);

  if (!resultado.ok) {
    console.error(
      "[preflight] No se generó ningún artefacto. Configura los secretos o ejecuta con --unsigned (modo sin firma explícito).",
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    args.mode === "unsigned"
      ? "[preflight] OK en modo unsigned explícito; no se usaron certificados."
      : "[preflight] OK: variables presentes y configuración de release lista (valores no impresos).",
  );
  if (presente(process.env, "CSC_NAME")) {
    console.log("[preflight] Firma por CSC_NAME: electron-builder validará la identidad en el keychain.");
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[preflight] ${error.message}`);
    console.error(ayuda());
    process.exitCode = 1;
  }
}

module.exports = {
  evaluarPreflight,
  parseArgs,
  grupoNotarizacion,
  faltantesFirma,
  VARIABLES_FIRMA,
};
