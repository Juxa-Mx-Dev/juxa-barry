"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { limiteVpn, puedeUsarVpn } = require("./vpn-tier");

test("VPN: free limitado, pro ampliado, business ilimitado", () => {
  assert.equal(puedeUsarVpn("free", 0.5).permitido, true);
  assert.equal(puedeUsarVpn("free", 2).permitido, false);
  assert.equal(limiteVpn("free").gbMes, 1);
  assert.equal(puedeUsarVpn("pro", 50).permitido, true);
  assert.equal(puedeUsarVpn("pro", 150).permitido, false);
  assert.equal(puedeUsarVpn("business", 99999).permitido, true);
  assert.equal(limiteVpn("desconocido").gbMes, 1); // fail-closed → free
});
