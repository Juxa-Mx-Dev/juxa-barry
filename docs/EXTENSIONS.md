# Extensiones locales de Barry

Barry instala extensiones desde una carpeta local, un ZIP o el catálogo JUXA
(con verificación Ed25519), valida su `manifest.json`, guarda el estado en
`userData/extensions.json` y ejecuta **solo content scripts** en un mundo
aislado de Chromium. La instalación desde el catálogo es manual y solo se
ofrece si la app tiene configurada la llave pública de publicación; no hay
auto-actualización.

## Manifest mínimo

```json
{
  "manifest_version": 3,
  "name": "Resaltador JUXA",
  "version": "1.0.0",
  "description": "Resalta citas en páginas permitidas.",
  "permissions": ["storage", "notifications"],
  "content_scripts": [
    {
      "matches": ["https://*.example.com/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "action": { "default_title": "Resaltador" }
}
```

Ejemplo instalable: [examples/extension-demo](examples/extension-demo). Activa el
modo desarrollador y elige esa carpeta; el script agrega un marcador en
`example.com` y `*.example.org`.

`name` es la identidad local: reinstalar una extensión con el mismo `name`
actualiza su carpeta y conserva el estado activa/desactivada. El id interno es
`ext_<slug>-<hash8(name)>`.

## Flujo de instalación

1. Se lee `manifest.json` con un límite de 64 KiB. JSON inválido, campos
   obligatorios ausentes o versiones mal formadas se rechazan con motivo.
2. Se validan permisos contra un registro conocido. Un permiso desconocido
   rechaza la instalación; no se aceptan strings arbitrarios.
3. Se validan los `content_scripts`: al menos uno, `matches` HTTP(S), rutas
   relativas sin `..`, `run_at` en `document_end`/`document_idle`,
   `all_frames: false`, `world: ISOLATED`, sin `document_start`.
4. Se inventaría la carpeta o el ZIP con límites. Se rechazan symlinks,
   archivos especiales, `.git`/`.svn`/`.hg`/`.ssh`, `.env*` (excepto
   `.env.example`), claves privadas y paquetes que superen los topes.
5. Se copia/extrae a `userData/extensions/.staging-*`, se verifica que todos
   los archivos declarados existan y se reemplaza la carpeta final de forma
   atómica (con rollback si falla el guardado del estado).
6. Se persiste el registro en `userData/extensions.json`.

### Instalación desde el catálogo (firma Ed25519)

La instalación remota sigue el contrato del servicio JUXA (`GET /extensions`,
`GET /extensions/:id`, `GET /extensions/:id/files/<ruta>`) y verifica todo
localmente antes de instalar:

1. Descarga el detalle del paquete y cada archivo (manifest incluido), y
   comprueba `sha256` y tamaño de cada uno contra lo publicado.
2. Recalcula el `digest` igual que el publicador (líneas `ruta:sha256\n`
   ordenadas por ruta) y verifica la firma Ed25519 del string
   `juxy-ext-v1\n<id>\n<version>\n<digest>\n` con la llave pública PEM de
   `JUXY_EXTENSIONS_PUBLIC_KEY`.
3. Comprueba que `id` y `version` firmados coinciden con el manifest y que no
   hay downgrade respecto a la versión instalada.
4. Escribe en una carpeta temporal e instala con el instalador de carpeta
   (reutiliza toda su validación); limpia el temporal.

Es fail-closed: sin llave pública, sin firma o firma inválida, no se instala.
No se confía en `firma.estado` del servidor; la verificación es local. Solo se
admite `https` (o `http` para localhost) y se rechazan redirecciones a otro
origen, traversal y rutas absolutas.

### Límites

| Límite | Valor |
|---|---|
| `manifest.json` | 64 KiB |
| Archivos por extensión | 500 |
| Peso total descomprimido | 10 MiB |
| Peso por archivo | 2 MiB |
| Profundidad de carpetas | 8 |
| ZIP comprimido | 20 MiB |
| Entradas del ZIP | 500 |
| Permisos declarados | 20 |
| Content scripts | 20 |
| Matches por content script | 30 |

El lector ZIP solo admite ZIP clásico, sin cifrado, métodos 0 (almacenado) y 8
(deflate). Rechaza ZIP64, symlinks, entradas duplicadas, rutas absolutas,
traversal, CRC inválido y nombres incoherentes entre header local y central.

## Modelo de ejecución

- **Persistencia:** `userData/extensions.json` (metadatos y `developerMode`).
  Archivos: `userData/extensions/<id>/`.
- **Inyección:** `webContents.executeJavaScriptInIsolatedWorld(worldId,
  [{ code }])`, con un `worldId` estable por extensión y pestaña (≥ 1000). El
  script ve el DOM, pero no las variables JavaScript de la página ni Node.
- **CSS:** `webContents.insertCSS`; las claves se guardan por pestaña y
  extensión para retirarlas al desactivar.
- **Momentos:** `document_end` se inyecta en `dom-ready`; `document_idle` en
  `did-finish-load`. Solo frame principal.
- **Páginas permitidas:** la URL debe ser `http:`/`https:`, pasar la política
  de Barry (`url-policy`: allowlist/blocklist, loopback y metadata bloqueados) y
  coincidir con un `matches` del content script.
- **Exclusiones:** pestañas privadas, páginas `file://` (inicio, búsqueda,
  error), el shell de Ajustes y cualquier frame hijo.
- **Ciclo de vida:** al activar o instalar se intenta inyectar en las pestañas
  abiertas que coincidan. Al desactivar se retira el CSS; el JavaScript ya
  ejecutado permanece hasta recargar la pestaña.
- **Acción:** `action.default_title` y `default_icon` se validan y se muestran
  como metadatos. No se abren popups ni páginas de extensión con privilegios.
- **Modo desarrollador:** habilita instalar carpetas sin empaquetar. Los ZIP se
  pueden instalar siempre. El botón de carpeta queda deshabilitado si el modo
  está apagado.
- **Sin código en main:** el proceso principal solo lee JSON, copia archivos y
  ejecuta content scripts por la API aislada de `webContents`. Nunca hace
  `require()`, `eval()` ni `session.loadExtension` del paquete instalado.
- **IPC:** los handlers `extensions:*` solo aceptan al `webContents` del shell
  de Barry; un renderer de página no puede instalar, borrar ni activar nada.

## Modelo de amenaza

### Activos

- Contenido y sesión de las páginas que el usuario visita (DOM, cookies de la
  partición, formularios, tokens en memoria).
- `userData` de Barry (historial, ajustes, archivos locales, estado de
  extensiones).
- Integridad del proceso principal y de la UI de Ajustes.

### Adversarios

- **Extensión maliciosa:** un paquete local que el usuario instala. Es el
  adversario principal. Tiene código arbitrario en el renderer por diseño.
- **Página maliciosa:** intenta escapar del mundo aislado, confundir a la UI o
  inducir a instalar algo.
- **Atacante local:** modifica archivos en `userData` o el paquete antes de
  instalarlo.
- **Paquete corrupto o zip bomb:** busca agotar disco/memoria o escapar del
  destino.

### Límites de confianza y mitigaciones

| Amenaza | Mitigación |
|---|---|
| Traversal / escritura fuera del destino | Validación de cada ruta, `path.resolve` + comprobación de prefijo, rechazo de `..`, rutas absolutas y backslashes. |
| Zip bomb / agotamiento | Límites de entradas, bytes comprimidos/descomprimidos, bytes por archivo y `maxOutputLength` en inflate. |
| Symlinks y archivos especiales | `lstat`, rechazo de symlinks en origen, ZIP, copia y lectura; realpath acotado a la carpeta gestionada. |
| Secretos dentro del paquete | Rechazo de `.env*` (excepto `.env.example`), claves privadas, `.npmrc`, `.netrc` y `.git`. |
| Código de extensión en main | El instalador no importa ni evalúa el paquete; el runtime usa `executeJavaScriptInIsolatedWorld`. |
| Colisión entre extensiones | Un `worldId` distinto por extensión y pestaña; no comparten globals. |
| Inyección en páginas no permitidas | `matches` + `url-policy` + solo HTTP(S) + exclusión de privadas/shell. |
| Permisos falsos | Registro cerrado de permisos conocidos; los desconocidos rechazan el manifest. |
| IPC desde una página | Comprobación de `event.sender.id === shellView.webContents.id`. |
| Manifest que promete de más | Se rechazan background, service workers, popups, `host_permissions`, `optional_*`, `content_security_policy`, `web_accessible_resources`, `commands`, etc. |
| Zip con nombre mentiroso | Se compara el nombre del header local con el central y se verifica CRC. |

### Riesgos residuales (honestos)

1. **Instalar una extensión es ejecutar código en el renderer.** Un content
   script tiene acceso completo al DOM de la página y puede leer o modificar
   formularios, texto y credenciales visibles. El aislamiento impide tocar las
   variables JS de la página y Node, pero **no** impide exfiltrar lo que el DOM
   expone. La instalación es una decisión de confianza del usuario.
2. **Los permisos son declarativos, no concesiones.** Barry no implementa
   `chrome.cookies`, `chrome.history`, `chrome.tabs` ni APIs equivalentes. Un
   manifest que declare `cookies` no obtiene cookies; el permiso solo se muestra
   con su riesgo. Los permisos desconocidos se rechazan.
3. **La firma solo cubre el catálogo.** Las extensiones instaladas desde el
   catálogo JUXA se verifican con Ed25519; las instaladas desde carpeta o ZIP
   local siguen siendo de confianza del usuario, sin verificación criptográfica
   ni reputación.
4. **No hay auto-actualización.** Actualizar exige reinstalar el paquete.
5. **`executeJavaScriptInIsolatedWorld` es una API privilegiada** que no está
   sujeta a la CSP de la página. Es intencional para content scripts, pero
   significa que la CSP del sitio no limita al código de la extensión.
6. **Ataque local / TOCTOU.** Un atacante con escritura en `userData` puede
   alterar archivos después de la instalación. El runtime vuelve a comprobar
   que el archivo resuelva dentro de la carpeta gestionada, pero no puede
   defender un equipo ya comprometido.
7. **Sin limpieza de JS al desactivar.** El JavaScript ya ejecutado sigue vivo
   hasta recargar. Solo el CSS insertado se retira.
8. **Sin `document_start`, `all_frames` ni navegación SPA.** Los scripts se
   inyectan en carga completa del frame principal; un `pushState` no dispara una
   nueva inyección.
9. **Extensiones globales, no por perfil.** El archivo exigido es
   `userData/extensions.json`; el estado se comparte entre perfiles de Barry.
10. **Acción sin popup.** `action` se valida y se muestra, pero no hay UI de
    acción en la barra ni popup.

## Verificación

```bash
npm test        # incluye manifest, store, permisos, ZIP, instalador y runtime
npm run check   # sintaxis de main/preload/renderer y módulos nuevos
```

Los tests puros cubren validación/rechazo de manifest, persistencia, permisos,
match patterns, ZIP (traversal, symlink, CRC, límites), instalación desde
carpeta/ZIP, instalación remota (firma Ed25519, downgrade, traversal) y
selección por URL/política. La inyección real se verificó con
Electron y CDP el 2026-12-03:

- `userData` temporal con la extensión demo instalada por el instalador real.
- `http://example.com:8099/` servida en local con `--host-resolver-rules` y
  abierta con el deep link `juxa://open`.
- Resultado: `#barry-demo-badge` presente en el DOM y
  `typeof globalThis.__barryDemoIsolated === "undefined"` en el mundo principal
  de la página. El content script corrió, pero su global solo existe en el
  mundo aislado.

No se simula una extensión activa en los tests.
