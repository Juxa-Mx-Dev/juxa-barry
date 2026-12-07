# Tab hover preview — 2026-12-07

**Objetivo:** paridad Chrome: al pasar el cursor por una pestaña, mostrar una preview visual sin que quede oculta por el `WebContentsView`.

## Implementación

- Renderer: hover con delay 320 ms; envía el id y rect de la pestaña; oculta al salir, click, drag, scroll, blur o cambio de pestaña.
- Main: `tabs:preview-show` captura la página (`capturePage`), la redimensiona a 340 px y abre/posiciona una **BrowserWindow frameless, transparente, no focusable, always-on-top, ignore mouse events** cerca de la pestaña.
- `tabs:preview-hide` la oculta; se oculta al cerrar la ventana, blur o quit.
- Sin capturas en disco; data URL en memoria. Sin PII adicional.

## Verificación (Electron/Playwright)

- Dos pestañas; hover en Example Domain → preview visible con:
  - título **Example Domain**
  - host **example.com**
  - imagen capturada 340 px
  - bounds 340×246 cerca del tab.
- Al mover el cursor fuera → `visible=false`.
- Funciona con el contexto multi-ventana (el popup se ancla a la ventana dueña).
- Evidencia: `docs/evidence/tab-preview.png`.

## Límites

- Preview decorativa, no focusable; la navegación por teclado sigue en las pestañas.
- No se cachea la captura; se regenera en cada hover (coste bajo, páginas estáticas).
- Sin producción ni `/Applications`; PR #9.
