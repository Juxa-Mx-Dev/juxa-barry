# Fondo de nueva pestaña — 2026-12-07

- Presets: **Predeterminado, Aurora, Trama, Cálido**.
- Selector en Ajustes → Apariencia; se guarda en el perfil (`startBackground`) y se aplica a pestañas abiertas y nuevas vía IPC.
- La start page no depende de localStorage entre WebContents; lee el valor por `start:background` y escucha `start:background-update`.
- Verificado: seleccionar Aurora actualiza la pestaña existente y la nueva (`data-bg="aurora"`).
- Sin producción; PR #9.
