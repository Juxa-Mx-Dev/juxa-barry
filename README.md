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

## Pruebas

```bash
npm test
```
30 tests de stores, ranking y AI Overview. El resto se verifica con la app en
vivo y la auditoría de staging.

## Límites (siguiente slice)

JXMail auth/sesión real, perfiles/sync/passwords/private/find/zoom/print,
extensiones/plugins runtime, firma/notarización y empaquetado.
