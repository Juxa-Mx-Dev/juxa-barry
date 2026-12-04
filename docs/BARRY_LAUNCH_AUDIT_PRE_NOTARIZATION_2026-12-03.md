# Auditoría de lanzamiento previa a notarización — Barry v0.1.2

## Veredicto
**Listo para staging y pruebas de usuario.** No listo para distribución pública hasta
firma/notarización y cierre legal. La app abre, navega, busca, responde con citas,
bloquea phishing, gestiona contraseñas locales y se actualiza por feed.

## Cerrado en esta campaña
- Identidad canónica del molde (mark cowl+rayo, lockups, favicons, OG, icono icns).
- Shell Chrome-parity: reabrir pestaña ⌘⇧T, Ctrl+Tab, menú de pestaña (mute/duplicar/fijar),
  descargas con progreso, búsqueda de pestañas ⌘⇧A.
- Contraseñas: formulario propio + generador.
- Búsqueda/IA: precisión de entidades, autocomplete, highlight, sticky tabs, skeleton,
  disclosure móvil, copy sin configuración interna.
- Distribución: v0.1.2 publicada, feed sirviendo 0.1.2, updater E2E `available`.

## Auditado en vivo
- App instalada `/Applications` v0.1.2; icono del molde (caché de iconos purgada).
- Sitio staging 200; home/developers; descarga pública 200; mobile sin overflow.
- ADS staging 20/20 p95 518 ms; consentimiento y plan gate.

## Bloqueos de lanzamiento (pre-notarización)
| Gap | Tipo | Dueño |
|---|---|---|
| Firma Apple/Authenticode | Infra/cuentas | Equipo |
| Legal DPIA/CMP/EULA/términos | Legal | Razonador |
| ONE real (entitlements) | Infra | Equipo |
| DNS/HSTS `barry.juxa.io` | Infra | Hostinger |
| Passkeys/sync de contraseñas | Infra+legal | Equipo |
| SSO/SAML/SCIM | Infra | Equipo |

## Funciones locales pendientes (puedo hacerlas)
- HTTPS-only, modo lectura, pausa/reanudar descargas, zoom por sitio, spellcheck,
  highlight de términos en overview, estados vacíos, axe del Native.

## Criterio de salida a público
1. Firma/notarización verificada en un Mac limpio.
2. Legal firmado y ONE real.
3. `barry.juxa.io` con TLS/HSTS.
4. E2E de update real 0.1.2→0.1.3 y uninstall limpio.
