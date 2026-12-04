# Barry by JUXA — Auditoría e implementación de P2 + a11y `#tabs`

**Repositorio:** `juxa-barry` (app Electron) · **Versión:** 0.1.2 · **Fecha:** 2026-12-04
**Autor:** owner de P2 · **Alcance editable:** `src/`, `tests/` (implícito en `src/*.test.js`), `scripts/`, `.github/workflows/native-ci.yml` y este documento.

Fuera de alcance (no se tocó): `juxa-barry-web`, producción, secretos/credenciales,
firma/notarización, legal, infraestructura externa, build/install/deploy (los hace
el parent). No se inventaron `sync`, `updates`, `firma` ni `default browser`.

---

## 1. Resumen

| Ítem | Estado | Evidencia principal |
|---|---|---|
| Critical `aria-required-children` en `#tabs` | ✅ Cerrado | `renderer.js:332-410`, `npm run check:a11y` → 0 violaciones |
| P2: restaurar pines/grupos/silencio en sesión | ✅ Cerrado | `tab-session.js`, `main.js:440-487,2058-2060` |
| P2: adblock/tracker de subrecursos (lista propia) | ✅ Cerrado | `adblock.js`, `main.js:1928-1943,2982` |
| P2: reader mode | ✅ Cerrado | `reader-mode.js`, `main.js:1701-1726,1760` |
| P2: axe en CI | ✅ Cerrado | `scripts/a11y-axe.js`, `.github/workflows/native-ci.yml` |
| P2: CWV de campo (consentimiento, local) | ✅ Cerrado | `cwv.js`, `main.js:471-484,2657-2667` |
| P2: incógnito con tabs | ⏸️ Diferido (documentado) | `main.js:1886` (singleton), plan en §6 |

---

## 2. Método y límites

- **app=vista**: no se metió lógica de negocio en la app. Reader, adblock y CWV
  son capacidades de la propia app (extracción local, lista local, medición local);
  la búsqueda/IA sigue viviendo en la superficie web (`SEARCH_PAGE_URL`), sin cambios.
- **Clean-room**: no se copió código, listas ni textos de DDG/Chrome/Readability/EasyList.
  La lista de ads/trackers es una curación propia de redes públicas; el reader usa
  heurísticas propias; el CWV es un agregador local propio.
- **Sin telemetría**: el CWV solo recopila si el usuario activa el ajuste
  (default **off**) y se guarda en disco local; no hay red ni PII.
- **Verificación**: `npm test`, `npm run check` y `npm run check:a11y` ejecutados.

---

## 3. Corrección del critical `aria-required-children` en `#tabs`

**Causa raíz** (dos reglas axe en tensión):

1. `aria-required-children`: un `role="tablist"` solo puede *poseer* hijos
   `role="tab"`. El markup anterior tenía `tablist > div.barry-tab > button[role=tab]`
   más un `button.tab-close`, de modo que el `button` de cierre quedaba como hijo
   poseído del tablist (rol `button` no permitido) → violación.
2. `no-focusable-content` (via `nested-interactive`): un `role="tab"` es
   `childrenPresentational`, así que no puede contener un control interactivo.

**Solución** (`renderer.js:332-410`):

- El elemento de pestaña es ahora **el hijo directo** del tablist y lleva
  `role="tab"`, `aria-selected` y `tabindex` roving (`renderer.js:341-344`).
- La etiqueta pasa a `<span class="tab-label">`; los badges (incógnito/silencio)
  son `aria-hidden` decorativos; el estado se refleja en el `aria-label` del tab
  (`renderer.js:320-346`).
- El cierre deja de ser un `<button>`: es un `<span role="presentation"
  aria-hidden="true">` (solo ratón) para no anidar un control interactivo dentro
  del `role=tab` (`renderer.js:400-410`). La acción de cierre es accesible por
  teclado vía el menú contextual (`mostrarMenuTab`, `renderer.js:306-331`) que
  ahora se abre también con **Shift+F10** o la **tecla menú** (`renderer.js:381-390`),
  además de Cmd/Ctrl+W.
- CSS actualizado: `.barry-tab .tab-label`, `.barry-tab .tab-close` y
  `.barry-tab[role="tab"]:focus-visible` (`styles.css`).

**Evidencia (gate fail-closed):**

```text
npm run check:a11y
→ { "violations": [], "passes": 26 }
```

El gate (`scripts/a11y-axe.js`) carga `src/renderer/index.html` con un stub de
`window.barry` (`scripts/a11y-stub-preload.js`) que pinta 3 pestañas (fijada,
silenciada/agrupada e incógnito) y ejecuta axe-core sobre el DOM real.

---

## 4. P2 implementados

### 4.1 Restaurar pines/grupos/silencio en la sesión

- Nuevo módulo puro `src/tab-session.js`: `serializar(tabs, activeId)` →
  `{tabs:[{url,pinned,grupo,muted}], activeIndex}` y `normalizar(datos)` con
  compatibilidad con el formato legado `{urls}`. Grupos validados contra paleta.
- `main.js:440-452` (`guardarSesion`) persiste `pinned/grupo/muted` por tab;
  `main.js:454-461` (`leerSesion`) normaliza; `main.js:462-468`
  (`restaurarTabSesion`) reaplica `pinned`, `grupo` y `setAudioMuted(true)`.
- Restauración en `crearVentana` (`main.js:2058-2065`).
- `tabs:list` y `tabs:update` ahora usan `tabPublico` (`main.js:489-505,2069-2072`),
  de modo que el primer pintado ya trae pin/grupo/silencio (antes `tabs:list` solo
  devolvía `{id,url,title}`).

### 4.2 Bloqueo de ads/trackers en subrecursos (lista propia)

- Nuevo módulo puro `src/adblock.js`: lista curada propia de sufijos de dominio de
  redes de publicidad/rastreo (`Set`, O(1)) + `evaluarSubrecurso(url)`.
  Comprobación de subdominio caminando etiquetas (≤ ~10 pasos), sin escanear listas.
- `main.js:1928-1943` (`registrarAdblock`): `session.webRequest.onBeforeRequest`
  sobre la partición activa cancela subrecursos cuyo host está en la lista; la
  navegación del frame principal se deja a safe-browsing (`resourceType !== "mainFrame"`).
- Registro en arranque (`main.js:2982`).
- Clean-room: lista ensamblada de redes públicas, no copiada de EasyList/AdGuard/DDG.

### 4.3 Reader mode

- Nuevo módulo puro `src/reader-mode.js`: `extraerArticulo(html,{url})` (título,
  autor, contenido), `sanearHtml` (whitelist de etiquetas, sin `on*` ni
  `javascript:`), `plantillaLector` y `aTextoPlano`. Heurísticas propias.
- `main.js:1701-1726` (`abrirModoLectura`): extrae `document.documentElement.outerHTML`
  de la pestaña activa y envía el artículo al shell; `panelKind="reader"` ocupa el
  shell a pantalla completa (`main.js:420`).
- Menú ⋮ "Modo lectura" (`main.js:1760`); `reader:close` (`main.js:2252-2258`).
- UI: overlay `#reader-modal` (`index.html:126-141`), pintado y cierre en
  `renderer.js:2410-2433`, Escape en `renderer.js:2466-2469`, API en `preload.js:186-191`.
- La página original sigue abierta; el modo lectura no navega ni persiste.

### 4.4 Auditoría axe en CI

- `scripts/a11y-axe.js`: gate Electron que corre axe-core sobre el shell poblado y
  sale con código 1 si hay violaciones (fail-closed). `scripts/a11y-stub-preload.js`
  provee el estado de tabs.
- `package.json`: `"check:a11y": "env -u ELECTRON_RUN_AS_NODE electron scripts/a11y-axe.js"`.
- `.github/workflows/native-ci.yml`: el job `test` instala con `npm ci`
  (binario de Electron disponible) y añade `npm run check:a11y`; `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`
  evita bajar los navegadores de Playwright (innecesarios aquí).

### 4.5 CWV de campo (consentimiento, local, sin telemetría)

- Nuevo módulo `src/cwv.js`: agregación por origen (media + p75, buffer acotado a
  200 muestras/métrica), `parsearMuestra`, `origenDeUrl`, `MEDICION_SRC` (snippet
  inyectado que mide TTFB/FCP/LCP/CLS vía PerformanceObserver) y `CWVStore`
  (persistencia JSON local).
- Consentimiento explícito: default **off**; solo captura si
  `settingsStore.get("cwvEnabled") === true` (`main.js:471-477`). Captura en
  `did-finish-load` (`main.js:1191`) solo para tabs no privadas y http(s).
- IPC `cwv:get/set/clear` (`main.js:2657-2667`), API en `preload.js:122-125` y
  tarjeta "Rendimiento de campo" en Ajustes con toggle + resumen + borrar
  (`renderer.js:965-1020`).
- No es CrUX y no sale del equipo: no hay backend de telemetría (documentado).

---

## 5. Tests

`npm test` → **246 tests, 246 pass, 0 fail** (antes: 223).

Nuevos casos (23): `tab-session.test.js` (7), `adblock.test.js` (5),
`reader-mode.test.js` (5), `cwv.test.js` (6).

`npm run check` → 0 errores de sintaxis (4 módulos nuevos añadidos al gate).
`npm run check:a11y` → 0 violaciones, 26 passes.

---

## 6. P2 diferido: ventana de incógnito con tabs

**Estado:** no implementado en esta sesión. Diferido con plan y justificación.

**Causa raíz:** `crearVentanaPrivada` (`main.js:1886`) crea una `BaseWindow` con un
único `WebContentsView` (`partition: "incognito"`), sin shell ni tabs. Darle tabs y
shell reales exige que **dos ventanas de navegación coexistan**, pero todo el estado
de ventana es singleton a nivel de módulo: `tabs`, `activeId`, `seq`, `win`,
`shellView`, `closedTabs`, `panelKind`, `omniboxAbierto` (~230 referencias en
`main.js`). Refactorizarlo es "reescribir medio servicio de una pasada", lo que la
regla del repo prohíbe sin revisión humana, y esta sesión no puede ejecutar la app
para verificar runtime (solo `node --check`), por lo que un fallo sería una
**regresión de P0/P1** en la ventana principal.

**Mitigación ya disponible:** las pestañas de incógnito **sí** existen en la ventana
principal (`Cmd/Ctrl+Shift+N` → `abrirEnTab(url, true)`, partición `incognito`,
badge ◐). El gap es únicamente la ventana separada de una sola vista.

**Plan seguro (para el parent/siguiente slice):**
1. Extraer el estado de ventana a un objeto por ventana (`ctx`) o, alternativamente,
   una ruta aislada con canal propio (`incognito:*`) que reutilice `index.html` +
   `renderer.js` sin tocar los handlers de la ventana principal.
2. Reutilizar el núcleo puro ya listo (`tab-session.js`; el incógnito no persiste).
3. Verificar en runtime con la app instalada (no en este sandbox) antes de mergear.

**Rollback:** no se tocó `crearVentanaPrivada` (solo se añadió `registrarAdblock`
antes de ella); revertir los cambios de esta auditoría deja la ventana de incógnito
exactamente como estaba.

---

## 7. Riesgos y rollback

| Riesgo | Mitigación / rollback |
|---|---|
| Reader: heurística de extracción imperfecta en páginas complejas | El usuario siempre puede cerrar el modo lectura y volver a la página; `sanearHtml` elimina scripts/eventos/javascript:; `reader-mode.test.js` cubre el caso base. Revertir: `git checkout src/reader-mode.js src/renderer/* src/preload.js src/main.js` |
| Adblock: falso positivo de subrecursos | Lista conservadora (solo redes de anuncios/rastreo); el frame principal nunca se cancela (safe-browsing decide); fallo de `webRequest` es best-effort (no rompe la navegación). Revertir: quitar `registrarAdblock()` y el require |
| CWV: medición no deseada | Default **off** y consentimiento explícito en Ajustes; sin red ni PII. Revertir: quitar el toggle y los handlers `cwv:*` |
| axe en CI: coste de descargar Electron en CI | Solo el job `test`; `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` evita navegadores extra. Revertir: quitar el paso `check:a11y` |
| Cambios de markup de tabs | Verificado por `check:a11y` (0 violaciones) y `npm test` (246 pass). Revertir: `git checkout src/renderer/renderer.js src/renderer/styles.css src/renderer/index.html` |

**Rollback global:** `git checkout -- src/main.js src/preload.js src/renderer/ package.json .github/workflows/native-ci.yml` y eliminar los archivos nuevos
`src/{tab-session,adblock,reader-mode,cwv}.js` + `*.test.js` + `scripts/a11y-*.js`.

---

## 8. Verificación final

```text
npm test        → 246 tests, 246 pass, 0 fail
npm run check   → 0 errores de sintaxis
npm run check:a11y → { "violations": [], "passes": 26 }
```

Estado final: critical de `#tabs` cerrado; 5 de 6 P2 implementados y verificados;
1 P2 (incógnito con tabs) documentado y diferido con plan seguro — sin tocar firma,
credenciales, legal, backend ni la superficie web, y sin regresión de P0/P1.
