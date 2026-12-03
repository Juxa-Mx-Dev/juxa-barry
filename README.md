# Barry by JUXA — navegador Native (Electron)

Navegador de trabajo de JX Labs. **Búsqueda propia JUXA Search** (no Google/Bing/
DuckDuckGo), tabs, historial persistente, favoritos, ajustes, descargas, tema
día/noche, menú nativo y página de error propia.

## Arranque con búsqueda propia

El BFF de búsqueda vive en el harness (`/api/v1/web/native/search`) y exige
sesión del panel o una llave S2S para Native (`x-barry-search-key`).

```bash
# En el harness (con el motor configurado):
BARRY_SEARCH_KEY=<secreto> JUXA_HARNESS_NATIVE_WEB=on \
DEEPSEEK_BASE_URL=... DEEPSEEK_API_KEY=... npm run server

# En Barry Native:
BARRY_SEARCH_URL=http://127.0.0.1:3100 BARRY_SEARCH_KEY=<secreto> npm start
```

Sin llave, la página de búsqueda muestra un estado honesto (“JUXA Search no está
conectado”); nunca cae a un buscador externo.

## Pruebas

```bash
node --test src/history-store.test.js src/settings-store.test.js src/bookmarks-store.test.js
```
15 tests de stores (historial, settings, favoritos). El resto se verifica con la
app en vivo y la auditoría de staging.

## Límites (siguiente slice)

JXMail auth/sesión real, perfiles/sync/passwords/private/find/zoom/print,
extensiones/plugins runtime, firma/notarización y empaquetado.
