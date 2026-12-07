# Múltiples ventanas principales por contexto — 2026-12-07

**Alcance:** Juxy by JUXA (Electron), macOS runtime.
**PR:** #9 → `develop`. Sin producción, sin `/Applications`, sin merge.

## Arquitectura

- **WindowContext** por ventana: `win`, `shellView`, `tabs`, `activeId`, `panelKind`, `omniboxAbierto`, `closedTabs`, `splitViewId`, `webPanelView`, `principal`, `auxiliar`.
- **AsyncLocalStorage** conserva el contexto durante awaits; `contextoActual()` prioriza el ALS y, para menús/atajos globales, la ventana principal realmente enfocada (las auxiliares no capturan comandos).
- **IPC routing** por `event.sender` → contexto (shell y cada tab); los handlers corren dentro de `alsContexto.run(ctx, …)`.
- **Eventos de tabs y shell** envueltos con `enContexto`, de modo que navegación, títulos, favicons, find-in-page, paneles y bounds no cambian de ventana.
- **Menús** nativos: macOS barra del sistema; Windows/Linux template + ⋮. `Nueva ventana` (`Cmd/Ctrl+N`) crea un contexto completo.
- **Sesión**: la principal conserva la sesión persistida; las ventanas nuevas abren start page y no sobrescriben la sesión primaria. Los bounds del principal se restauran desde `window-bounds.json` validado por pantalla.
- **Auxiliares**: incógnito tiene su propio contexto de start (búsqueda aislada) y es `auxiliar` para no capturar el menú principal.

## Ventanas adaptativas verificadas

Área útil 1512×850:

| Ventana | Tamaño | Ratio |
|---|---|---|
| Principal | 1391×779 | 0.92 |
| Segunda | 1089×620 | 0.72 |
| Tercera | 998×620 | 0.66 |
| Marketplace/incógnito | 1179×661 / 1089×620 | 0.78 / 0.72 |

Cascada de 28 px, mínimos 900×620, siempre dentro del área útil.

## Pruebas E2E (Electron/Playwright)

- Abrir **3 ventanas principales** desde el menú; cada una tiene su propio shell, tabs y start.
- Búsquedas independientes: `?q=uno`, `?q=dos`, `?q=tres` en ventanas distintas; ningún cruce.
- `tabs.new` en una ventana no altera las otras (1→2 vs 1 vs 1).
- Panel `settings` en una ventana devuelve `settings`; la otra devuelve `null`.
- Nueva pestaña desde el menú va a la ventana realmente enfocada.
- Incógnito busca en su propio contexto; la ventana principal conserva su tab/URL.
- Cerrar una ventana secundaria deja intacta la principal; se limpian shell/tabs y el contexto.
- Una ventana: búsqueda, ajustes, marketplace y start sin errores de consola.

## Límites

- **Persistencia multi-ventana entre reinicios**: **cerrada** (2026-12-07, misma rama). La sesión se guarda como `{ version: 2, windows: [{ bounds, tabs, activeIndex }] }` en `session-restore.json`; `before-quit` persiste todas las ventanas principales (tabs + bounds) y al arrancar `restaurarVentanas()` recrea cada una. Incógnito y marketplace siguen siendo efímeros. Compatible con el formato legado de una sola ventana (`normalizarVentanas` lo migra). Evidencia E2E: `docs/evidence/multiwindow-persist-2026-12-07.json` (2 ventanas con `example.com`/`example.org`, bounds 1391×779 y 1089×620, restauradas tras relanzar). Aislamiento de datos en E2E vía `BARRY_USER_DATA_DIR`.
- **Windows/Linux runtime**: template y roles listos; verificación E2E en host Windows pendiente.
- **Extensión**: se aplican a todos los contextos al instalar/desactivar; falta E2E con un paquete real.
- **Marketplace**: catálogo remoto vacío; instalación local real. Handoff al carril Harness enviado para catálogo browser-only.
