"use strict";

/**
 * Auditor axe del shell con el tablist poblado (modo Electron).
 *
 * Carga `src/renderer/index.html` con un stub de `window.barry` que pinta 3
 * pestañas (fijada, silenciada/agrupada, incógnito) y ejecuta axe-core sobre
 * el DOM resultante. Sale con código 1 si hay cualquier violación WCAG 2.x A/AA
 * (fail-closed). Es el gate de accesibilidad que corre en CI.
 *
 * Uso: electron scripts/a11y-axe.js   (o npm run check:a11y)
 */

const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const AXE_PATH = require.resolve("axe-core/axe.min.js");
const INDEX_PATH = path.join(__dirname, "..", "src", "renderer", "index.html");

let fallo = false;

function resumir(resultado) {
  return {
    url: resultado.url,
    violations: (resultado.violations || []).map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      help: v.help,
    })),
    passes: (resultado.passes || []).length,
  };
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "a11y-stub-preload.js"),
      contextIsolation: false,
      sandbox: false,
      nodeIntegration: false,
    },
  });

  try {
    await win.loadFile(INDEX_PATH);
    // Da tiempo a que renderer.js pinte el tablist del stub.
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const axeSource = fs.readFileSync(AXE_PATH, "utf8");
    await win.webContents.executeJavaScript(axeSource);
    const resultado = await win.webContents.executeJavaScript(
      `window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"] } }).then((r) => r)`,
    );
    const resumen = resumir({ ...resultado, url: win.webContents.getURL() });
    console.log(JSON.stringify(resumen, null, 2));
    if (resumen.violations.length > 0) fallo = true;
  } catch (error) {
    console.error("axe-audit: error de ejecución", error);
    fallo = true;
  } finally {
    win.destroy();
    app.exit(fallo ? 1 : 0);
  }
});

app.on("window-all-closed", () => {
  /* el auditor controla la salida explícitamente */
});
