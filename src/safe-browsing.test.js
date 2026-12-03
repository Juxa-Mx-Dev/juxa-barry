"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SafeBrowsing, analizar, hostDeUrl } = require("./safe-browsing");

function listas() {
  return { bloqueados: new Set(["malware.example", "phish.test"]), permisos: new Set(["juxa.io"]) };
}

test("bloquea host exacto y subdominio de la lista", () => {
  assert.equal(analizar("https://malware.example/x", listas()).veredicto, "bloqueado");
  assert.equal(analizar("https://login.phish.test/x", listas()).veredicto, "bloqueado");
  assert.equal(analizar("https://phish.test@evil.example/", listas()).veredicto, "sospechoso");
});

test("allowlist gana sobre heurística", () => {
  const r = analizar("https://juxa.io/", listas());
  assert.equal(r.veredicto, "permitido");
  assert.equal(r.motivo, "allowlist");
});

test("heurísticas: IP, puerto, userinfo, TLD de abuso", () => {
  assert.equal(analizar("http://192.168.0.1/", listas()).motivo, "ip_literal");
  assert.equal(analizar("https://banco.example:8080/", listas()).motivo, "puerto");
  assert.equal(analizar("https://paypal.com@evil.example/", listas()).motivo, "userinfo");
  assert.equal(analizar("https://promo.xyz/", listas()).motivo, "tld_abuso");
});

test("lookalike de marca", () => {
  assert.equal(analizar("https://paypa1.com/login", listas()).motivo, "lookalike_paypal");
  assert.equal(analizar("https://g00gle.com/", listas()).motivo, "lookalike_google");
  assert.equal(analizar("https://juxa.io/", listas()).veredicto, "permitido");
});

test("URL no http no se evalúa como navegación", () => {
  assert.equal(analizar("file:///etc/passwd", listas()).motivo, "no_http");
  assert.equal(hostDeUrl("chrome://settings")?.host, undefined);
});

test("parsea feeds hosts, líneas y csv urlhaus", () => {
  const sb = new SafeBrowsing({ dir: os.tmpdir() });
  const hosts = sb.parsear("hosts", "0.0.0.0 malware.example\n127.0.0.1 localhost\n# comentario");
  assert.deepEqual(hosts, ["malware.example"]);
  const lineas = sb.parsear("lineas", "https://phish.test/a\n# x\n");
  assert.deepEqual(lineas, ["phish.test"]);
  const csv = sb.parsear("csv-urlhaus", '"date","url"\n"2026","https://bad.example/x"');
  assert.deepEqual(csv, ["bad.example"]);
});

test("actualiza con fetch falso y persiste caché", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "barry-safe-"));
  const fetchFalso = async (url) => ({
    ok: true,
    status: 200,
    async text() {
      if (url.includes("openphish")) return "https://phish.test/a\n";
      if (url.includes("urlhaus")) return '"x","https://bad.example/x"\n';
      return "0.0.0.0 malware.example\n";
    },
  });
  const sb = new SafeBrowsing({ dir, fetchImpl: fetchFalso });
  const estado = await sb.actualizar();
  assert.equal(estado.error, null);
  assert.ok(sb.evaluar("https://bad.example/").veredicto === "bloqueado");
  const otro = new SafeBrowsing({ dir });
  otro.cargar();
  assert.ok(otro.listas.bloqueados.has("malware.example"));
});
