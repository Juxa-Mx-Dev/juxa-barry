"use strict";

/**
 * Stub de `window.barry` para el auditor axe (scripts/a11y-axe.js).
 * Simula un shell con pestañas que ejercitan el markup completo del tablist:
 * fijada, silenciada/agrupada e incógnito. Así el pintado de tabs de
 * renderer.js se verifica contra axe con datos reales de estado.
 *
 * Solo se usa en pruebas; no se empaqueta (scripts/ no entra en el build).
 */

window.barry = {
  tabs: {
    list: async () => ({
      activeId: "tab_1",
      tabs: [
        { id: "tab_1", url: "https://juxa.io", title: "JUXA", pinned: true },
        { id: "tab_2", url: "https://example.org/docs", title: "Documentación", grupo: "azul", muted: true },
        { id: "tab_3", url: "", title: "", privada: true },
      ],
    }),
    onUpdate: () => () => {},
    new: async () => {},
    close: async () => {},
    activate: async () => {},
    mute: async () => {},
    pin: async () => {},
    duplicate: async () => {},
    group: async () => {},
  },
  updates: { onUpdate: () => () => {} },
  bookmarks: { has: async () => false, toggle: async () => ({ changed: false }) },
  autofill: { list: async () => [] },
  panel: { onOpenRequest: () => {}, onUpdate: () => {}, data: async () => ({}), open: async () => {}, close: async () => {} },
  menu: { open: async () => {} },
  navigate: async () => {},
  back: async () => {},
  forward: async () => {},
  reload: async () => {},
  setZoom: async () => {},
  print: async () => {},
  savePage: async () => {},
  stopFind: async () => {},
  find: async () => {},
  theme: async () => ({}),
  setTheme: async () => {},
  onTheme: () => {},
  cuenta: async () => null,
  onCuenta: () => {},
  login: async () => {},
  passwords: { touch: async () => {}, onLocked: () => {} },
  qr: async () => null,
  onQrOpen: () => {},
  onPolicyBlocked: () => {},
  onFindOpen: () => {},
  onFind: () => {},
  reader: { onShow: () => {} },
  cwv: { get: async () => ({ enabled: false, resumen: [] }) },
};
