# Extensiones locales de Barry

Barry instala extensiones locales desde una carpeta o un ZIP, valida su
`manifest.json` y las carga con **`session.loadExtension` de Electron/Chromium**.
El usuario las ve en Ajustes → Extensiones, con sus permisos declarados y su
estado real. No hay tienda, descargas remotas ni auto-actualización.

## Qué hace el manager

- Instala una **carpeta** o un **ZIP** y valida el manifest antes de copiar nada.
- Lista las extensiones activas, desactivadas y con error, más las cargadas
  fuera del manager.
- Activa/desactiva con `session.loadExtension` / `session.removeExtension`.
- Elimina la carpeta local y el registro.
- Muestra los permisos de API y de host tal como los declara el manifest.
- Si Chromium rechaza la carga, conserva el error y permite reintentar. Nunca
  simula que una extensión está activa.

## Manifest mínimo

```json
{
  "manifest_version": 3,
  "name": "Resaltador JUXA",
  "version": "1.0.0",
  "description": "Resalta citas en páginas permitidas.",
  "permissions": ["storage"],
  "host_permissions": ["https://*.example.com/*"],
  "action": { "default_title": "Resaltador" },
  "content_scripts": [
    {
      "matches": ["https://*.example.com/*"],
      "js": ["content.js"],
      "css": ["content.css"]
    }
  ]
}
```

Carpeta resultante:

```text
mi-extension/
├── manifest.json
├── content.js
└── content.css
```

El nombre se recorta a 75 caracteres y la descripción a 132. La versión usa 1 a
4 enteros separados por punto. El manifest debe ser JSON válido.

## Validación antes de cargar

1. `manifest_version` 2 o 3 (MV3 recomendado; MV2 genera aviso).
2. `name`, `version` y `description` con formato válido.
3. `permissions`, `optional_permissions`, `host_permissions` y
   `optional_host_permissions` como listas de strings.
4. Patrones de host solo HTTP(S) o `<all_urls>`; otros esquemas se rechazan.
5. `content_scripts` y `background` con rutas **locales**, nunca URLs remotas.
6. CSP: `unsafe-eval` genera aviso; orígenes remotos de script son error.
7. ZIP clásico: sin cifrado, sin ZIP64, sin symlinks, sin rutas `..`, CRC
   válido y dentro de límites.
8. Nada de `.env` (salvo `.env.example`), claves privadas, `.npmrc`, `.netrc`
   ni carpetas `.git`/`.ssh` dentro del paquete.

### Límites del manager

| Límite | Valor |
|---|---|
| `manifest.json` | 1 MiB |
| ZIP comprimido | 64 MiB |
| Archivos descomprimidos | 5,000 |
| Peso total descomprimido | 100 MiB |
| Peso por archivo | 16 MiB |
| Entradas del ZIP | 2,000 |
| Permisos / hosts | 64 entradas |
| Extensiones registradas | 200 |

## Dónde vive

- Estado: `userData/extensions-<perfil>.json`.
- Archivos: `userData/extensions/<perfil>/<clave>/`.
- Runtime: la partición del perfil activo
  (`persist:barry` o la del perfil), con `allowFileAccess: true`.
- Al arrancar se cargan las marcadas como activas antes de crear pestañas.
- El ID real (`extensión de Chromium`) se guarda tras la carga; la clave local
  es la carpeta gestionada.

## Modelo de amenaza

| Amenaza | Mitigación |
|---|---|
| Traversal / escritura fuera del destino | Validación de cada ruta y comprobación de prefijo antes de copiar/extraer. |
| Zip bomb / agotamiento | Límites de entradas, bytes y `maxOutputLength` en inflate. |
| Symlinks | Se omiten en la copia; el lector ZIP los rechaza. |
| Secretos del desarrollador | Se rechazan `.env*` (excepto `.env.example`), claves y `.npmrc`/`.netrc`. |
| Código de extensión en main | El manager no importa ni evalúa el paquete; lo carga Chromium. |
| Permisos falsos | Se muestran los declarados; las APIs reales las aplica Chromium según el manifest. |
| IPC desde una página | Los handlers `extensions:*` solo aceptan al `webContents` del shell de Ajustes. |
| Estado mentiroso | La lista compara el store con `session.getAllExtensions()`; un fallo de carga se muestra como error. |

### Riesgos residuales (honestos)

1. **Instalar una extensión es ejecutar código en el navegador.** Chromium
   aplica los permisos declarados, pero una extensión maliciosa puede leer o
   modificar lo que el usuario ve. La instalación es una decisión de confianza.
2. **No hay firma ni identidad de editor.** Se confía en el paquete local.
3. **No hay auto-actualización.** Actualizar exige reinstalar.
4. **Electron soporta un subconjunto de las APIs de Chrome.** Una extensión que
   funciona en Chrome puede fallar en Barry; el error se muestra tal cual.
5. **Sin tienda ni revisión automática.** El portal `/developers` es un envío
   manual para el programa en borrador; no publica nada.
6. **Sin pagos.** El revenue share 70/30 y el umbral USD 50 del portal son un
   borrador no vinculante; no hay pasarela ni payout.

## Verificación

```bash
npm test        # manager, manifest, ZIP, store, permisos y resto del navegador
npm run check   # sintaxis de main/preload/renderer y módulos
```

Los tests puros usan un adapter falso para el manager y un ZIP generado en el
test. La carga real con Chromium se verifica con la app en vivo; no se simula
una extensión activa.
