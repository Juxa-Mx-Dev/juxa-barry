# Menú adaptativo, ventanas y marketplace nativo — 2026-12-07

**Alcance:** Juxy by JUXA (Electron), macOS runtime + patrón Windows/Linux.
**Límites:** sin producción, sin `/Applications`, sin merge. PR #9 a `develop`.

## 1. Auditoría vs competencia

| Producto | macOS | Windows/Linux | Extensiones |
|---|---|---|---|
| Safari | Menú de aplicación en la barra del sistema; File/Edit/View/History/Bookmarks/Window/Help; ventanas nativas | No aplica | Ajustes de Safari, no marketplace separado |
| Chrome | Menú de aplicación en la barra del sistema; File/Edit/View/History/Bookmarks/Profiles/Tab/Window/Help | Sin barra de menú; **⋮ nativo** en ventana | `chrome://extensions` y Web Store en pestaña |
| Edge | Menú de aplicación; perfiles/favoritos/historial | ⋮ en ventana | Página de extensiones en pestaña |
| Firefox | Menú de aplicación; Tools/Add-ons | Barra de menú opcional o hamburguesa | Add-ons Manager en pestaña |
| Arc | Menú de aplicación; sidebar como superficie principal | ⋮/sidebar | Página de extensiones |

**Patrón que adopta Juxy**
- **macOS:** `Menu.setApplicationMenu` en la barra del sistema. No hay menú HTML que pueda quedar detrás del `WebContentsView`.
- **Windows/Linux:** el mismo template se registra como menú de aplicación; la ventana principal usa el **⋮ nativo** (Chrome-style) y el marketplace nativo muestra el menú completo de la ventana. Se añadió **Salir** en Archivo solo fuera de macOS.
- **Todos:** menús nativos con aceleradores, roles de plataforma y sin acciones rotas.
- **Marketplace:** ventana `BrowserWindow` nativa con el menú global completo (macOS barra del sistema; Windows/Linux barra de la ventana), como pidió el dueño. Chrome abre Web Store en pestaña; Juxy usa ventana nativa por decisión de producto.

## 2. Ventanas adaptativas

Política implementada:
- Ventana principal: **92%** del área útil o **bounds restaurados** desde `window-bounds.json` validados contra las pantallas.
- Ventanas auxiliares (incógnito/marketplace): primera **78%**, segunda **72%**, tercera **66%**, mínimo 900×620, cascada de 28 px, siempre dentro del área útil.
- Si el área es pequeña, el mínimo evita ventanas inutilizables; no se sale del monitor.
- Se guardan bounds en resize/move/hide; la auxiliar no persiste (deliberado: es efímera).

Evidencia runtime (macOS 1512×847 útil):
- Principal **1391×779 (0.92)**.
- Marketplace **1179×661 (0.78)**.
- Incógnito **1089×620 (0.72)**, cascada.
- Menú: `Juxy by JUXA · Archivo · Editar · Ver · Historial · Herramientas · Extensiones · Ventana · Ayuda`; incluye **Marketplace de extensiones…** y **Nueva ventana de incógnito**.

**Diferencia con Safari:** Safari no reduce automáticamente ventanas existentes; Juxy aplica una política propia: principal grande y auxiliares decrecientes. Verificado abriendo marketplace + incógnito.

## 3. Marketplace nativo

- Ventana `BrowserWindow` dedicada, preload aislado, `autoHideMenuBar:false`; mismo menú completo de la app.
- **Instaladas** reales desde el runtime local: activar/desactivar, eliminar (con confirmación) y abrir carpeta.
- **Instalación local**: ZIP y carpeta (carpeta requiere modo desarrollador); errores visibles, sin simular éxito.
- **Catálogo JUXA**: consulta real a `EXTENSIONS_URL`; hoy responde `{"extensions":[]}`, por lo que muestra “El catálogo aún está vacío” y no inventa paquetes.
- Estados vacío/error/carga; axe **0**; título y botones nativos; captura `docs/evidence/marketplace-native.png`.

## 4. Gaps y bloqueos

- **Múltiples ventanas principales completas** (cada una con tabs/sesión): requiere refactor de estado por ventana; hoy la principal es única y las auxiliares son incógnito/marketplace. Siguiente ola.
- **Catálogo remoto/instalación remota**: el servicio no publica paquetes; no se simula. La instalación local sí es real.
- **Windows/Linux runtime**: el template y roles están preparados, pero la verificación se hizo en macOS; falta host Windows para E2E.
- **Instalación de app**: A5 pospuesto; `/Applications` intacta.
- Menú/ventanas no tocan producción; PR #9 abierto a `develop`.
