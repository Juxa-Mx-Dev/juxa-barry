# Evidencia — fondos de nueva pestaña

Prueba Electron/Playwright:
- Ajustes → Apariencia → Fondo = `aurora`.
- Pestaña existente: `document.documentElement.dataset.bg === "aurora"`.
- `tabs.new()`: la nueva start page también `data-bg="aurora"`.
- Persistencia en profile settings `startBackground`.
- Sin errores de IPC (`start:background` registrado).
