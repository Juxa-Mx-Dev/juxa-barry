# Barry by JUXA — navegador Native (Electron)

Navegador de trabajo de JX Labs. **Búsqueda propia JUXA Search** (no Google/Bing/
DuckDuckGo), tabs, historial persistente, favoritos, ajustes, descargas, tema
día/noche, menú nativo y página de error propia.

## Arranque con búsqueda propia

El BFF de búsqueda vive en el harness (`/api/v1/web/native/search`) y el
AI Overview en `/api/v1/web/native/overview`; ambos exigen sesión del panel o
una llave S2S para Native (`x-barry-search-key`).

```bash
# En el harness (con el motor configurado):
BARRY_SEARCH_KEY=<secreto> JUXA_HARNESS_NATIVE_WEB=on \
DEEPSEEK_BASE_URL=... DEEPSEEK_API_KEY=... npm run server

# En Barry Native:
BARRY_SEARCH_URL=http://127.0.0.1:3100 BARRY_SEARCH_KEY=<secreto> npm start
```

Sin llave, la página de búsqueda muestra un estado honesto (“JUXA Search no está
conectado”); nunca cae a un buscador externo.

“Respuesta de Barry” (AI Overview) se genera solo con las fuentes del ranking,
exige citas `[n]` válidas y se abstiene con `[PENDIENTE: verificación]` cuando
las fuentes no alcanzan. Sin BFF se puede usar el fallback directo con
`DEEPSEEK_API_KEY` (solo proceso main) y `BARRY_OVERVIEW_MODEL` (por defecto
`deepseek-flash`).

## Escritorio

- **Bandeja:** cerrar la ventana en macOS/Windows la oculta; “Salir” en el menú
  de la bandeja (o Cmd/Ctrl+Q) cierra de verdad. La bandeja permite mostrar,
  ocultar, nueva pestaña, incógnito y salir.
- **Atajo global:** `CommandOrControl+Shift+J` muestra u oculta Barry.
- **Notificaciones nativas:** una por respuesta de Modo IA y una por descarga
  terminada; nunca una por token.
- **Auto-arranque:** opcional desde Ajustes → Inicio; nunca se activa solo.
- **Deep links:** `juxa://open?url=https%3A%2F%2F…` abre una URL y
  `juxa://search?q=…` busca en JUXA Search. Se registran con
  `setAsDefaultProtocolClient` y se manejan por `open-url` (macOS) y `argv`
  (Windows, con instancia única).
- **Actualizaciones:** `electron-updater` con feed propio por
  `BARRY_UPDATE_FEED` (provider `generic`). Sin feed queda deshabilitado: no
  hay fallback a GitHub, no se consulta la red y no se descarga nada. En la app
  empaquetada se comprueba al arrancar y cada 4 h; si hay versión nueva se
  notifica de forma nativa y la descarga/instalación las decide el usuario en
  Ajustes (botón «Reiniciar e instalar» cuando está lista).
- **Archivos locales:** conector de solo lectura con consentimiento por carpeta
  (diálogo nativo + confirmación). La raíz se persiste en
  `userData/local-files.json`; listar/leer está acotado a texto, profundidad y
  bytes, no sigue symlinks y no sube nada.
- **Tareas programadas:** cola persistente en `userData/scheduler.json` con
  tick en main. Solo abre URL, busca o muestra un recordatorio; no ejecuta
  código arbitrario. Al terminar, notifica.
- **Emparejamiento:** `device_id` persistente en
  `userData/device-pairing.json` (sin secretos). Se muestra/copia desde
  Ajustes, el menú y `--show-device-id` / `--copy-device-id`.

## Release, firma y feed

El release nativo se construye manualmente con
`.github/workflows/native-release.yml` (matrix macOS dmg+zip / Windows NSIS
x64), sube artifacts y **no crea GitHub Releases**. El preflight
`scripts/preflight-signing.js` es fail-closed: sin `CSC_*`/`APPLE_*` falla con
la lista exacta; el modo sin firma exige `--unsigned` explícito. Firma,
notarización, entitlements, `CFBundleURLTypes` para `juxa://` y publicación del
feed propio (`latest-mac.yml`/`latest.yml`) están en
[docs/RELEASE-SIGNING.md](docs/RELEASE-SIGNING.md).

```bash
npm run release:preflight -- --platform mac --unsigned
npm run dist:mac:unsigned
```

## Pruebas

```bash
npm test
npm run check
```
Tests puros de stores, ranking, AI Overview, política de URLs, preflight de
release y los módulos de actualizador, archivos locales, scheduler y
emparejamiento. El resto se verifica con la app en vivo y la auditoría de
staging.

## Límites (siguiente slice)

JXMail auth/sesión real, sync de perfiles, descarga/instalación real del
updater en un feed desplegado y extensiones/plugins runtime. El pipeline de
firma/notarización está listo, pero no se ejecutó con certificados reales.
