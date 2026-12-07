# Omnibox quick actions — 2026-12-07

- Al enfocar el omnibox vacío se muestran acciones rápidas con icono y atajo:
  - Nueva pestaña (`Cmd/Ctrl+T`)
  - Abrir ajustes (`Cmd/Ctrl+,`)
  - Ver historial / favoritos / descargas (paneles laterales)
- Las acciones comparten navegación por teclado (↑/↓/Enter/Esc) y `aria` del listbox.
- Al escribir desaparecen y quedan búsqueda + historial/favoritos + Google-Suggest.
- Verificado en Electron: 5 acciones visibles; “Abrir ajustes” abre el modal; al escribir “clima” queda la fila de búsqueda.
- Evidencia: `docs/evidence/omni-actions.png`. Sin producción; PR #9.
