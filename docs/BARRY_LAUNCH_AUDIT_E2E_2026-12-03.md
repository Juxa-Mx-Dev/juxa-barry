# Barry — Auditoría de lanzamiento y E2E desde la web (2026-12-03)

## Veredicto
**NO LISTA PARA LANZAMIENTO PÚBLICO.** La cadena web→descarga→instalación funciona hasta el
instalador, pero Gatekeeper bloquea la app descargada porque el DMG no está firmado ni
notarizado. Windows tiene el mismo hueco (Authenticode). El producto es usable por un
usuario técnico que salte el aviso; no por un usuario empresa.

## E2E ejecutado (real)

| Paso | Comando/evidencia | Resultado |
|---|---|---|
| Sitio staging | GET `/` y `/developers/` | 200, CTA a `releases/latest` |
| Release público | `gh release view v0.1.0` | DMG 100,416,879 B · ZIP 97,296,650 B · NSIS 88,317,622 B · `latest*.yml` |
| Descarga anónima | curl al asset DMG | 200, 100,416,879 B |
| Montaje DMG | `hdiutil attach` | OK, volumen `Barry by JUXA 0.1.0-arm64` |
| Firma / Gatekeeper | `spctl -a -vv` | **FAIL**: "code has no resources but signature indicates they must be present" |
| Codesign | `codesign -dv` | ad-hoc, `Identifier=Electron`, sin Developer ID |
| Primer arranque | `open` app empaquetada | Gatekeeper requiere bypass manual |
| App en dev | Electron 45.6.1 `npm start` | Arranca, restaura sesión, ventana real |

## Matriz empresa (Chrome/Edge/Brave/Comet)

| Capacidad | Barry | Estado |
|---|---|---|
| Descarga e instalación firmada | DMG/NSIS sin firma | P0 |
| Notarización Apple / Authenticode | No | P0 |
| Auto-update con feed | `latest*.yml` publicado; falta `BARRY_UPDATE_FEED` y E2E de actualización | P1 |
| Políticas empresariales | allow/block por host + archivo local | L2; faltan GPO/MDM/extensiones forzadas |
| SSO/SAML/SCIM | No | P1 para empresa |
| Perfiles aislados | Sí (`persist:barry-<perfil>`) | OK |
| Bóveda de contraseñas | safeStorage + archivo 600 | OK |
| Safe Browsing | No | P0 seguridad |
| Extensiones | runtime local aislado (sin chrome.*) | L1; sin tienda/firma |
| Historial/favoritos/descargas | Sí, por perfil | OK |
| Incógnito | Sí, partición aislada | OK |
| Búsqueda propia + IA con citas | Sí, BFF/MCP | OK |
| Ads con consentimiento | Sí, JUXA ADS staging | OK (sin legal) |
| Accesibilidad | axe Native sin medir | P1 |
| Telemetría/crash reporting | No | P1 |
| Desinstalación limpia | NSIS/DMG estándar | OK |

## P0 de lanzamiento (bloquean público)
1. Firmar y notarizar macOS (Developer ID + notarytool) y Authenticode en Windows.
2. Publicar feed de actualización (`BARRY_UPDATE_FEED`) y probar actualización real.
3. Safe Browsing o lista de bloqueo mantenida.
4. Legal: DPIA/CMP/EULA/términos y firma del razonador; sin esto no hay ads/pagos reales.
5. ONE real (entitlements) y `barry.juxa.io` con DNS/TLS/HSTS.
6. Checks de PR verdes (GitHub Actions hoy bloqueado por billing).

## P1
- SSO/SAML/SCIM y políticas MDM para empresa.
- axe/a11y del Native y CWV de campo.
- Telemetría/crash y actualizaciones diferenciales.
- Firma de extensiones y tienda.
- CI en GCP para tests nativos (hoy solo Windows/tests vía Cloud Build).

## P2
- Migración a Electron 45 ya hecha; vigilar EOL de Chromium cada 8 semanas.
- Localización completa es/en y páginas de error propias.

## Evidencia
- Release: https://github.com/Juxa-Mx-Dev/juxa-barry/releases/tag/v0.1.0
- Sitio: https://juxa-barry-web-staging-571188952452.us-central1.run.app
- Este documento + logs de los comandos arriba.
