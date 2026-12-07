# Barry by JUXA — Auditoría de paridad como navegador

**Repositorio:** `juxa-barry` (app Electron) · **Versión:** 0.1.2 · **Fecha:** 2026-12-04
**Referentes:** DuckDuckGo Browser (desktop) y Google Chrome (desktop).
**Alcance editable:** `src/`, `tests/` (implícito en `src/*.test.js`) y este documento.

Fuera de alcance (no se tocó): `juxa-barry-web`, producción, secretos/credenciales,
firma/notarización, legal, infraestructura externa, build/install/deploy (los hace
el parent).

---

## 1. Método y límites

Auditoría de producto navegador con evidencia `archivo:línea` y pruebas ejecutadas
(`npm test`, `npm run check`). Cada capacidad se compara contra DDG Browser/Chrome y
se clasifica:

- **P0** — defecto o ausencia que rompe una promesa ya hecha o una garantía básica.
- **P1** — brecha de paridad relevante y ejecutable sin firma/credenciales/legal/backend.
- **P2** — mejora o brecha menor, o que exige trabajo grande/riesgoso.
- **Bloqueado** — depende de backend, firma, credenciales, dictamen legal o una
  capacidad de la web que no pertenece a la app (regla app=vista).

**Reglas respetadas:**
- **app=vista**: la búsqueda (`start:web-search`, `start:web-overview`) y la IA viven
  en la superficie web avanzada (`SEARCH_PAGE_URL`/`BARRY_SEARCH_URL`); la app solo
  consume HTTP. No se metió lógica de negocio en la vista (`src/main.js:122-144`).
- **Clean-room**: no se copió marca, assets, textos ni código de DDG/Chrome; las
  mejoras son patrones funcionales propios con denominación y textos JUXA.
- **No inventar**: `sync`, `updates` con feed real y `default browser` no se
  simularon; quedan documentados como bloqueados.

---

## 2. Matriz resumen

| Área | Estado | Prioridad | Evidencia |
|---|---|---|---|
| Tabs / restauración de sesión | ✅ Parcial | P2 (pines/grupos no se restauran) | `main.js:435,444,1081,1984,1990` |
| Historial | ✅ | — | `history-store.js`, `main.js:2798-2833` |
| Descargas | ✅ | P1 cerrado (acciones) | `main.js:548,1993,2015-2062` |
| Favoritos | ✅ | — | `bookmarks-store.js`, `main.js:2798` |
| Passwords / autofill | ✅ | — | `password-vault.js`, `main.js:811,879,895` |
| Perfiles / incógnito | ✅ Parcial | P2 (incógnito sin tabs) | `profile-store.js`, `main.js:775,1854` |
| Extensiones | ✅ Parcial | P2 (sin tienda/firma) | `src/extensions/*`, `main.js:2571,2581` |
| Ajustes | ✅ | P1 cerrado (motores muertos) | `renderer.js:pintarSettings` |
| Atajos | ✅ | P1 cerrado (⌘1..9) | `main.js:1718`, `tab-shortcuts.js` |
| Find / zoom / print / PDF | ✅ | — | `main.js:666,676,688,694` |
| Permisos por sitio | ✅ **NUEVO** | P1 cerrado | `permissions-store.js`, `main.js:504` |
| Default browser | ⛔ Bloqueado | — | `main.js:2901` (solo `juxa://`) |
| Updates | ⛔ Bloqueado | — | `update-manager.js`, `main.js:2673` |
| Safe browsing / adblock / tracker | ✅ Parcial | P2 (sin bloqueo de subrecursos) | `safe-browsing.js`, `main.js:1114` |
| Sync | ⛔ Bloqueado | — | `README.md` "siguiente slice" |
| Reader / Translate | ⚠️ Parcial | P1 cerrado (disclosure) / P2 (reader) | `main.js:1626` |
| A11y | ✅ Parcial | P2 (auditoría axe en CI) | `index.html`, `renderer.js` |
| Performance | ✅ Parcial | P2 (CWV de campo) | `main.js:2849` (bfcache) |
| Privacidad | ✅ | P1 cerrado (cookies) | `main.js:2162`, `renderer.js` |
| Menús | ✅ | — | `main.js:1659,1718` |

---

## 3. Evidencia por área

### 3.1 Tabs / restauración de sesión — ✅ Parcial
- Mapa de tabs por `WebContentsView` con id secuencial (`main.js:1081`).
- Restauración de sesión persistida en `userData/session-restore.json`
  (`guardarSesion` `main.js:435`, `leerSesion` `main.js:444`, re-lectura al
  arrancar en `crearVentana`).
- Reabrir pestaña cerrada (pila de 20) `main.js:1990` + `reabrirTabCerrada`.
- Pines, grupos y silencio existen (`tabs:pin`, `tabs:group`, `tabs:mute`) pero
  **no se restauran** entre sesiones (solo URLs + activeIndex) → **P2**.

### 3.2 Historial — ✅
- `history-store.js`: persistencia JSON, dedupe por URL, tope 5000, búsqueda,
  escritura atómica, archivo corrupto apartado.
- Alta en `did-navigate` solo para `http(s)` no privadas (`main.js:1139`).
- IPC `history:list/search/clear` (`main.js:2798-2833`) + UI en `renderer.js:pintarHistorial`.

### 3.3 Descargas — ✅ (acciones cerradas en esta auditoría)
- `will-download` fija carpeta `Descargas`, progreso limitado a ~4/s, notificación
  única al terminar (`main.js:548-620`).
- Pausa/reanudar `main.js:1993`.
- **Añadido:** abrir (`shell.openPath`), mostrar en carpeta (`showItemInFolder`),
  cancelar y quitar del listado (`main.js:2015-2062`) con botones en el drawer
  (`renderer.js:607-641`) y formateo compartido `downloads-ui.js` (+tests).

### 3.4 Favoritos — ✅
- `bookmarks-store.js` (toggle, dedupe, tope 2000, búsqueda) + `bookmarks:toggle/has/list/remove`
  (`main.js:2798`) + estrella en el chrome (`renderer.js`).

### 3.5 Passwords / autofill — ✅
- Bóveda local con contraseña maestra scrypt + AES-256-GCM (`password-vault.js`,
  `vault-crypto.js`), TOTP (`totp.js`), verificación HIBP k-anonymity (`hibp.js`,
  `main.js:946`), import/export CSV (Chrome/Bitwarden) y bóveda cifrada.
- Autoguardado **HITL**: nunca persiste en silencio (`main.js:895`).
- Autofill por origen con `executeJavaScript` en la página (`main.js:811`).

### 3.6 Perfiles / incógnito — ✅ Parcial
- Perfiles con partición aislada por perfil (`profile-store.js:partitionFor`,
  `main.js:2718-2719`) y cambio que reinicia la app (`main.js:775-786`).
- Ventana de incógnito con partición `incognito` (`main.js:1854`) y pestaña de
  incógnito (`crearTab(url, true)`).
- **P2:** la ventana de incógnito es de una sola vista (sin tabs/shell).

### 3.7 Extensiones — ✅ Parcial
- Runtime local de content scripts aislados: instalación de carpeta/ZIP validando
  `manifest.json`, permisos, `matches`; inyección en mundo aislado
  (`src/extensions/*`, `main.js:2571,2581`). Mutaciones solo desde el shell
  (`esContextoShell`).
- **P2:** no hay tienda, firma de paquetes ni revisión (documentado en `EXTENSIONS.md`).

### 3.8 Ajustes — ✅ (motores muertos cerrado)
- Modal completo: cuenta, perfil, apariencia, búsqueda, privacidad, contraseñas,
  archivos locales, tareas, emparejamiento, actualizaciones, extensiones, idioma,
  accesibilidad, inicio, política y atajos (`renderer.js:pintarSettings`).
- **Cerrado:** el drawer de ajustes ofrecía `Google/Bing/Brave/DuckDuckGo` como
  motores, pero `SEARCH_ENGINES` en `main.js` solo tiene `barry` (opciones muertas,
  Regla #13/#15). Ahora el drawer usa `NOMBRES_MOTOR` (solo Barry Search).

### 3.9 Atajos — ✅ (⌘1..9 cerrado)
- Menú nativo con aceleradores (⌘T, ⌘W, ⌘Shift+T, ⌘L, ⌘R, ⌘[⌘], ⌘F, ⌘S, ⌘P, ⌘,)
  (`main.js:1718`) y atajo global `⌘Shift+J` (`main.js:331`).
- ⌘Tab/⌘Shift+Tab y ⌘Shift+A (buscar pestaña) en `before-input-event`.
- **Añadido:** `Cmd/Ctrl+1..9` cambia de pestaña (paridad Chrome), con helper puro
  `tab-shortcuts.js` (+tests) en `main.js` (`indiceTab`).

### 3.10 Find / zoom / print / PDF — ✅
- Buscar en página (`findInPage`) con contador `main.js:666`, zoom por nivel con
  tope `main.js:676`, imprimir `main.js:688` y guardar página completa `main.js:694`.
- PDF heredado de Chromium; **P2** verificar visor PDF en vivo.

### 3.11 Permisos por sitio — ✅ **NUEVO (P1 cerrado)**
- Antes: `setPermissionRequestHandler` denegaba todo salvo geolocalización/mic en la
  página local de búsqueda (fail-closed sin aviso), por lo que ningún sitio podía
  usar cámara/mic/ubicación/notificaciones.
- Ahora: `permissions-store.js` (puro, persistente por origen) + `resolverPermiso`
  (`main.js:504`) con **aviso nativo HITL** ("Permitir/Bloquear"), decisión recordada
  y revocable en Ajustes → Permisos de sitios (`renderer.js`, `main.js:789-800`).
- Conjunto mediado: geolocalización, notificaciones, cámara/mic, portapapeles,
  compartir pantalla; el resto sigue fail-closed.

### 3.12 Default browser — ⛔ Bloqueado
- Solo se registra el protocolo `juxa://` (`main.js:2901`), no el manejo de
  `http(s)` como navegador por defecto. En macOS exige registro LaunchServices de un
  binario **firmado/notarizado**; en Windows, entradas de registro del instalador.
  **Bloqueado por firma/notarización** (fuera de alcance). No se simuló.

### 3.13 Updates — ⛔ Bloqueado
- `update-manager.js` está completo y **fail-closed**: sin `BARRY_UPDATE_FEED` no se
  importa `electron-updater` ni se toca la red (`README.md:44-48`,
  `main.js:crearActualizador`, `updates:status` `main.js:2673`). Falta solo un feed
  real desplegado → **bloqueado** (infraestructura, no se inventa).

### 3.14 Safe browsing / adblock / tracker — ✅ Parcial (P2)
- `safe-browsing.js`: motor propio (URLhaus, OpenPhish, StevenBlack hosts) +
  heurísticas (IDN, IP literal, TLD de abuso, lookalike de marca). Se evalúa en
  `will-navigate` (`main.js:1114`) y se bloquea con página `blocked.html`.
- **P2:** el bloqueo aplica a navegación de frame principal, no a subrecursos
  (ads/trackers dentro de una página). Falta `session.webRequest.onBeforeRequest` con
  lista curada propia y presupuesto de performance (clean-room: no copiar listas de
  terceros sin dictamen). La lista StevenBlack ya aporta hosts de ads/trackers, pero
  no se aplica a subrecursos.

### 3.15 Sync — ⛔ Bloqueado
- `PRODUCT.md` propone sesiones/historial bajo cuenta JXMail; `README.md` lista
  "JXMail auth/sesión real, sync de perfiles" como siguiente slice. Sin backend de
  sync no hay nada que implementar en la app. **Bloqueado** (no se inventa).

### 3.16 Reader / Translate — ⚠️ Parcial
- Traducción: **cerrado** el envío silencioso de la URL a Google Translate; ahora hay
  **disclosure HITL** antes de abrir el traductor externo (`traducirPagina`,
  `main.js:1626`). El menú lo etiqueta "Traducir página (servicio externo)…".
- Reader mode: **P2** (no implementado; requiere extracción de artículo con calidad).

### 3.17 A11y — ✅ Parcial
- Chrome accesible: `role=tablist/tab`, `aria-label` en botones, `aria-live` en
  contador de find, `role=dialog` en modales, atrapado de foco (`renderer.js`), y
  ajuste "Reducir movimiento" (`renderer.js`).
- `axe-core` en devDependencies. **P2:** auditoría axe automatizada en CI (hoy manual).

### 3.18 Performance — ✅ Parcial
- `BackForwardCache` habilitado (`main.js:2849`), caches de búsqueda/overview/ads con
  TTL, progreso de descarga throttled, notificaciones una por evento.
- **P2:** no hay CWV de campo (CrUX propio) — depende de telemetría/consentimiento.

### 3.19 Privacidad — ✅ (cookies cerrado)
- HTTPS-only por defecto (`normalizarEntrada`), incógnito sin historial, redacción de
  PII antes de salir a la IA (`redactarPII`, `main.js:710`), permisos fail-closed.
- **Cerrado:** `privacy:clear` prometía borrar cookies pero no las incluía en
  `clearStorageData`; ahora incluye `"cookies"` (`main.js:2162`).

### 3.20 Menús — ✅
- Menú nativo ⋮ (`abrirMenuBarry` `main.js:1659`), menú de aplicación completo
  (`construirMenu` `main.js:1718`) y bandeja con mostrar/ocultar/nueva pestaña/
  incógnito/salir (`crearTray`).

---

## 4. Gaps cerrados en esta auditoría

| Gap | Prioridad | Archivos | Evidencia |
|---|---|---|---|
| Borrar datos no borraba cookies | P1 | `src/main.js` | `privacy:clear` incluye `cookies` |
| `npm run check` no cubría todos los fuentes | P0 | `package.json` | 11 archivos añadidos al gate |
| Sin `Cmd/Ctrl+1..9` para pestañas | P1 | `src/main.js`, `src/tab-shortcuts.js` | `indiceTab` + `before-input-event` |
| Permisos por sitio denegados en silencio | P1 | `src/permissions-store.js`, `src/main.js`, `src/preload.js`, `src/renderer/*` | `resolverPermiso` HITL + UI |
| Descargas sin abrir/mostrar/cancelar/quitar | P1 | `src/main.js`, `src/preload.js`, `src/renderer/*`, `src/downloads-ui.js` | IPC + drawer + tests |
| Motores de búsqueda muertos en drawer | P1 | `src/renderer/renderer.js` | usa `NOMBRES_MOTOR` |
| Traducción enviaba la URL a Google en silencio | P1 | `src/main.js` | `traducirPagina` con diálogo HITL |

**Nuevos tests:** `tab-shortcuts.test.js`, `permissions-store.test.js`,
`downloads-ui.test.js` (15 casos).

---

## 5. Gaps abiertos (P2, ejecutables pero no prioritarios aquí)

1. Restaurar pines/grupos/silencio en la sesión.
2. Ventana de incógnito con tabs y shell.
3. Bloqueo de ads/trackers en subrecursos (`webRequest` + lista propia curada).
4. Reader mode.
5. Auditoría axe en CI + CWV de campo.
6. Verificación en vivo del visor de PDF.

## 6. Gaps bloqueados (no se tocan; no se simulan)

| Gap | Bloqueado por |
|---|---|
| Default browser (http/https) | firma/notarización + registro de SO |
| Updates con feed real | infraestructura de publicación |
| Sync de perfiles/sesión | backend JXMail inexistente |
| Tienda/firma de extensiones | infraestructura + legal |
| Traductor JUXA propio | backend de traducción inexistente |
| SSO/MDM/SAML/SCIM | backend + legal |

---

## 7. Verificación

```text
npm test  → 223 tests, 223 pass, 0 fail (antes: 208)
npm run check → 0 errores de sintaxis (cobertura ampliada)
```

Estado final: la app mantiene todas las capacidades previas y suma permisos por
sitio (HITL), acciones de descarga, atajos ⌘1..9, borrado real de cookies, motor de
búsqueda único coherente y disclosure en traducción — sin tocar firma, credenciales,
legal, backend ni la superficie web.
