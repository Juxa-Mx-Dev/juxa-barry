# Release, firma y feed de Barry Native

Este documento cierra el flujo de release de Barry Native sin inventar
certificados ni feeds. El pipeline está listo para firmar cuando existan los
secretos reales; mientras no existan, produce artefactos **unsigned explícitos**
y lo dice.

## 1. Workflow de release

Archivo: `.github/workflows/native-release.yml`

- Se ejecuta manualmente (`workflow_dispatch`) con dos entradas:
  - `signing`: `unsigned` (predeterminado) o `signed`.
  - `feed_url`: URL base opcional del feed propio; si está vacía se usa la
    variable de repositorio `BARRY_UPDATE_FEED`.
- Matriz:
  - `macos-latest` → `dmg` + `zip`.
  - `windows-latest` → NSIS **x64**.
- En macOS la arquitectura la define el runner; no se fuerza `universal` ni
  `x64`. Si el release necesita una arquitectura específica, hay que fijarla en
  la matriz/build y volver a probar la firma.
- Usa `electron-builder` a través de `scripts/release-build.js` con
  `publish: "never"`.
- Sube los artefactos con `actions/upload-artifact@v4`:
  `release/*.dmg`, `*.zip`, `*.exe`, `*.blockmap` y `latest*.yml`.
- **No crea GitHub Releases** y **no publica** en el feed. La publicación del
  feed es un paso manual y deliberado.
- `BARRY_UPDATE_FEED` se usa solo para que electron-builder genere la metadata
  (`latest-mac.yml` / `latest.yml`) con provider `generic`; no se sube nada.

Comandos locales equivalentes:

```bash
# macOS firmado (falla si faltan credenciales)
node scripts/preflight-signing.js --platform mac --signed
BARRY_UPDATE_FEED=https://updates.example.invalid/barry npm run dist:mac

# macOS sin firma, explícito
node scripts/preflight-signing.js --platform mac --unsigned
npm run dist:mac:unsigned

# Windows (en un runner Windows; NSIS x64)
node scripts/preflight-signing.js --platform win --unsigned
npm run dist:win:unsigned
```

Los nombres de artefactos y metadatos los define electron-builder a partir de
`package.json`; no se renombran a mano porque el `sha512` del yml debe coincidir
con el archivo publicado.

## 2. Preflight de firma (fail-closed)

Archivo: `scripts/preflight-signing.js`.

```bash
node scripts/preflight-signing.js --platform mac --signed
node scripts/preflight-signing.js --platform win --signed
```

- El modo predeterminado es **signed**. Si falta algo, sale con código 1 y
  lista exactamente los nombres faltantes. Ejemplo real de una máquina sin
  secretos:

  ```text
  [preflight] plataforma=mac modo=signed resultado=FALLA
  [preflight] Faltan 5 variable(s) de firma/notarización:
    - CSC_LINK
    - CSC_KEY_PASSWORD
    - APPLE_ID
    - APPLE_APP_SPECIFIC_PASSWORD
    - APPLE_TEAM_ID
  ```

- **Unsigned jamás es silencioso**: hay que pasar `--unsigned`. El script
  imprime `MODO UNSIGNED EXPLÍCITO` y el build elimina `CSC_*` del proceso,
  pone `CSC_IDENTITY_AUTO_DISCOVERY=false` y desactiva notarización/firma.
- Nunca imprime valores de secretos, solo su presencia.
- Valida además:
  - `build/entitlements.mac.plist` existe (macOS firmado).
  - `build.mac.notarize` no está en `false` (macOS firmado).
  - `build.protocols` declara el esquema `juxa` (necesario para
    `CFBundleURLTypes` en macOS y el registro de Windows).

### Variables que revisa

| Plataforma | Firma | Notarización |
|---|---|---|
| macOS | `CSC_LINK` + `CSC_KEY_PASSWORD`, o `CSC_NAME` (identidad ya instalada) | `APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`, o `APPLE_API_KEY` + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER` (o `APPLE_API_KEY_P8` en base64, materializado por el workflow), o `APPLE_KEYCHAIN_PROFILE` |
| Windows | `CSC_LINK` + `CSC_KEY_PASSWORD`, o los alias `WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD` | No aplica |

`CSC_LINK` puede ser el `.p12` en base64, una URL `https` o una ruta de archivo
según electron-builder. En GitHub Actions se recomienda guardar el `.p12` en
base64 en el secreto `CSC_LINK`.

## 3. macOS: firma, hardened runtime y notarización

Configuración ya aplicada en `package.json`:

```json
"mac": {
  "hardenedRuntime": true,
  "gatekeeperAssess": false,
  "entitlements": "build/entitlements.mac.plist",
  "entitlementsInherit": "build/entitlements.mac.plist",
  "notarize": true
}
```

- `build/entitlements.mac.plist` habilita JIT, memoria ejecutable sin firma y
  desactiva la validación de librerías, requisitos de Electron con hardened
  runtime. No se habilita App Sandbox.
- `notarize: true` hace que electron-builder use `notarytool` cuando existen
  credenciales. Sin credenciales, electron-builder omite la notarización con
  warning; el preflight firmado no permite llegar a ese punto.
- El flujo recomendado de credenciales es `APPLE_ID` +
  `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`. La alternativa por API key
  requiere que `APPLE_API_KEY` sea una **ruta a un archivo `.p8`** en el
  runner; el workflow acepta `APPLE_API_KEY_P8` (base64) y lo materializa en
  `$RUNNER_TEMP/AuthKey.p8` antes del preflight.
- electron-builder importa el certificado, firma la app y sus helpers, envía a
  notarización y hace staple de la `.app` mediante `@electron/notarize`.

Verificación después de un build firmado:

```bash
codesign --verify --deep --strict --verbose=2 "release/mac-arm64/Barry by JUXA.app"
spctl --assess --type execute --verbose=4 "release/mac-arm64/Barry by JUXA.app"
xcrun stapler validate "release/mac-arm64/Barry by JUXA.app"
```

Sin certificados reales no se ejecutó ninguno de estos comandos en este repo:
quedan como verificación obligatoria del primer release firmado.

## 4. Windows: Authenticode

- Target NSIS x64 ya configurado en `package.json`.
- Firma con `WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD` (preferido) o
  `CSC_LINK` + `CSC_KEY_PASSWORD`.
- No existe notarización equivalente a Apple. El certificado Authenticode y la
  reputación de SmartScreen son responsabilidad del certificado real.
- En modo `unsigned`, el wrapper pone `signExecutable: false` y elimina
  `CSC_*`; el instalador se genera sin firma y Windows lo marcará como no
  verificado.

## 5. Deep links `juxa://`

`package.json` declara:

```json
"protocols": [
  { "name": "Barry Deep Link", "schemes": ["juxa"] }
]
```

electron-builder lo traduce a:

- macOS: `CFBundleURLTypes` en `Contents/Info.plist` con
  `CFBundleURLSchemes = ["juxa"]`.
- Windows: registro del protocolo durante la instalación NSIS.

El runtime ya llama `app.setAsDefaultProtocolClient("juxa")` y maneja
`open-url`/`argv`. Verificación:

```bash
/usr/libexec/PlistBuddy -c "Print :CFBundleURLTypes" \
  "release/mac-arm64/Barry by JUXA.app/Contents/Info.plist"
open "juxa://search?q=prueba"
```

## 6. Feed de actualizaciones propio

### Runtime

`BARRY_UPDATE_FEED` es la **única** fuente del feed. El updater usa
`electron-updater` con provider `generic`; si la variable no existe:

- no se carga `electron-updater`,
- no se consulta la red,
- no se descarga nada,
- **no hay fallback a GitHub** ni a ningún proveedor por defecto.

Solo se aceptan `https://` y `http://` en loopback (`localhost`, `127.0.0.1`,
`::1`), sin credenciales embebidas. La comprobación automática solo ocurre en
la app empaquetada: al arrancar (con retardo) y cada 4 horas. Una versión nueva
genera una notificación nativa «Actualización disponible»; cuando la descarga
termina, «Actualización lista; reiniciar» con acción para reiniciar e instalar.
Descargar e instalar siempre lo decide el usuario: el updater no descarga ni
instala en el arranque.

### Generar la metadata

El wrapper de build traduce `BARRY_UPDATE_FEED` a la configuración de
publicación `generic`, pero mantiene `publish: "never"`. electron-builder
escribe la metadata en `release/` sin subirla:

```bash
BARRY_UPDATE_FEED=https://updates.example.invalid/barry npm run dist:mac:unsigned
BARRY_UPDATE_FEED=https://updates.example.invalid/barry npm run dist:win:unsigned
```

Archivos esperados:

- macOS: `latest-mac.yml`, `.dmg`, `.zip` y sus `.blockmap`.
- Windows: `latest.yml`, `Setup*.exe` y su `.blockmap`.

Forma de la metadata (los valores los escribe electron-builder, no se
inventan ni se editan):

```yaml
version: <versión>
files:
  - url: <archivo.zip o .exe>
    sha512: <hash generado>
    size: <bytes>
  - url: <archivo.dmg>       # solo latest-mac.yml
    sha512: <hash generado>
    size: <bytes>
path: <archivo principal>
sha512: <hash generado>
releaseDate: '<fecha generada>'
```

`updates.example.invalid` es un dominio reservado de ejemplo: **no es un feed
real**. No se incluyó ninguna URL de producción en el repo.

### Publicar

1. Elegir un host HTTPS estático o CDN propio, por ejemplo
   `https://<host>/barry/`.
2. Subir `latest-mac.yml` y `latest.yml` junto con los artefactos que esos
   archivos referencian y sus `.blockmap`, conservando los nombres exactos.
3. No editar a mano `sha512`, `size`, `path` ni las URLs internas del yml.
4. Configurar `Cache-Control: no-store` (o `max-age=0`) para
   `latest*.yml`; los artefactos con versión pueden cachearse como inmutables.
5. Verificar antes de anunciar:

   ```bash
   curl -fsS https://<host>/barry/latest-mac.yml
   curl -fsS https://<host>/barry/latest.yml
   ```

   El `version` debe ser la nueva, y cada `sha512`/`size` debe coincidir con el
   archivo descargado.
6. Configurar `BARRY_UPDATE_FEED` en la app instalada. Sin esa variable el
   updater sigue deshabilitado.

El workflow de release **no** publica el feed ni crea un GitHub Release. Subir
los archivos al host es una decisión separada.

### Límite honesto del runtime

En una app de escritorio abierta desde Finder/Dock, las variables de entorno
del shell normalmente no existen. Hoy `BARRY_UPDATE_FEED` debe inyectarse en el
entorno del proceso (launchd, wrapper de lanzamiento o política del equipo).
No hay todavía un archivo de configuración empaquetado ni un campo de Ajustes
para el feed; eso queda como gap de producto, no se simula aquí.

## 7. Verificación local

```bash
npm ci
npm test
npm run check
node scripts/preflight-signing.js --platform mac --unsigned
node scripts/preflight-signing.js --platform mac --signed   # debe fallar sin secretos
```

El build Windows real se valida en el runner `windows-latest`; compilar NSIS
desde macOS puede requerir herramientas adicionales (Wine) y no es el camino
soportado.

## 8. Gaps honestos de este cierre

- No hay certificados Apple Developer ID ni Authenticode en el repo; no se
  firmó ni notarizó ningún artefacto real.
- No hay feed desplegado ni URL real; la documentación usa un dominio
  reservado.
- El workflow no publica releases ni feeds automáticamente.
- La validación de que la identidad `CSC_NAME` existe en el keychain la hace
  electron-builder durante el build; el preflight solo verifica presencia.
- El feed en runtime depende de `BARRY_UPDATE_FEED` en el entorno del proceso;
  falta configuración empaquetada/Ajustes para equipos sin variables de shell.
- Los artifacts de Actions se retienen 14 días; la conservación a largo plazo
  corresponde al host de release/feed.
