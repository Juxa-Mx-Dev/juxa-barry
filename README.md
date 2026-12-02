# Barry by JUXA — navegador independiente (scaffold)

Barry by JUXA es un navegador de trabajo con IA. Este repo es el scaffold del
**BARRY Native**: Electron + Chromium, sin motor propio.

## Estado

- [x] Ventana Electron con tabs y URL bar.
- [x] Atrás/adelante/recargar.
- [x] Drawer de historial/descargas (N1; verificación visual del drawer pendiente).
  Evidencia de toolbar: `docs/evidence/n1-toolbar.png`.
- [x] Marca “el rayo que avanza”: logo, isotipo, favicon, mono y brand kit
  (`assets/`, `brand/index.html`, `assets/brand-tokens.json`).
- [ ] Perfiles JXMail, vault y sesiones guardadas.
- [ ] Bridge Native ↔ Panel/Agent (CDP + input).
- [ ] PDF/media/auth completa, firma/notarización.
- [ ] Productización, MCP/API y marketplace.

## Correr

```bash
npm install
npm start
```

Requiere Node 20+ y una versión de Electron compatible con `WebContentsView`.
El `package.json` declara `electron ^33`; fija la versión exacta al instalar.

**Nota de entorno:** si `ELECTRON_RUN_AS_NODE=1` está definido (como en este
sandbox), Electron arranca como Node y `ipcMain` queda indefinido. El script
`start` usa `env -u ELECTRON_RUN_AS_NODE electron .` para limpiarlo.

### Primera ejecución verificada (N0)

- Evidencia: `docs/evidence/n0-first-run.png`.
- Abre ventana “Barry by JUXA”, toolbar, omnibox, pestaña “Nueva pestaña” y
  página `about:blank`.
- Pendiente de pulido: el menú de macOS muestra “Electron” en modo dev; el
  empaquetado fijará “Barry by JUXA”. Revisar tema claro/oscuro del chrome vs.
  página en N1.

## Seguridad

- `contextIsolation: true`, `sandbox: true`, sin `nodeIntegration`.
- La página web no tiene acceso a Node.
- El shell habla por `preload` + IPC validado.
- Solo URLs `http(s)`; el resto se normaliza a búsqueda o se bloquea.

## Pendiente crítico

- `SEARCH_URL` apunta a `https://barry.juxa.io/search?q=` como placeholder;
  debe conectarse a **Barry Search (JUXA Search)** real.
- El historial es en memoria; falta persistencia cifrada y sync por JXMail.
- La UI de historial/descargas y el bridge con el panel están en el plan
  (`docs/` del programa en el harness).
