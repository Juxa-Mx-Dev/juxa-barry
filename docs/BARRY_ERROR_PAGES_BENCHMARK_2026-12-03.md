# Benchmark de páginas de error/offline y posicionamiento de Barry

## Lo que hace cada navegador (público)
| Navegador | Copy/acciones en error de red/DNS/SSL | Fuente |
|---|---|---|
| Chrome | "This site can't be reached" · código `ERR_*` · "Try: checking the connection / proxy / firewall" · "Reload" · "Details". Sin buscador externo en la página. Offline: dino. | support.google.com/chrome |
| Edge | "This site can't be reached" · `ERR_*` · "Refresh" · "Search the web" (Bing). | support.microsoft.com/edge |
| Safari | "Safari Can't Connect to the Server" · "Try Again" · sin buscador. | support.apple.com/safari |
| Firefox | "Hmm. We're having trouble finding that site." · "Try Again" · "Check your connection" · "Report". | support.mozilla.org |
| Brave | "This site can't be reached" · "Reload" · "Search with Brave" (su buscador). | brave.com |
| Arc/Comet | Página sobria + reintento; Comet añade asistente IA. | arc.net / comet |

Patrón: **nunca** mandan a Google desde la página de error (salvo Edge/Bing, su propio buscador);
ofrecen reintento, diagnóstico y, como mucho, **su** buscador. El detalle técnico queda plegado.

## Error de Barry detectado (captura)
- Copy "Buscar en Google" y "Abrir Harness" en la página de error: **contradice** el producto
  (Barry Search propio) y expone un host interno al usuario final.
- Error crudo `ERR_SSL_UNRECOGNIZED_NAME_ALERT` visible sin plegar.
- Menú de macOS mostraba "Electron" en dev.

## Corrección aplicada
- "Reintentar" · "Buscar en Barry" (`search.html?q=`) · "Inicio". Se elimina Google y Harness.
- El error técnico pasa a `<details>Detalles técnicos</details>`.
- Copy: "Si sigue sin cargar, revisa tu conexión o vuelve al inicio."

## Diferenciador para el sitio (copy propuesto)
**"El navegador de trabajo de JUXA."**
- Busca con **Barry Search**, nuestro motor, sin Google ni Bing.
- Pregunta y redacta con **IA que cita fuentes** o se abstiene; nunca inventa.
- Tus pestañas, documentos y cuenta **JXMail** en un solo lugar.
- Sin rastreo publicitario; anuncios solo si los eliges, separados y etiquetados.
- Gratis. Pro sin anuncios cuando lo necesites.

Frase de cierre: "Barry no te lleva a Google. Te lleva a la respuesta."

## Gaps para ser usable/referencia/confiable
| Área | Gap | Prioridad |
|---|---|---|
| Distribución | Firma Apple + Authenticode; sin ella Gatekeeper/SmartScreen bloquean | P0 |
| Updates | `BARRY_UPDATE_FEED` publicado y E2E v0.1.0→v0.1.1 (feed ya sirve 0.1.1) | P0 |
| Legal | DPIA/CMP/EULA/términos y firma del razonador | P0 |
| ONE | Entitlements reales; hoy mock `verified:false` | P0 |
| Dominio | `barry.juxa.io` DNS/TLS/HSTS | P0 |
| CI | Checks de PR (GitHub Actions bloqueado; Cloud Build alterno) | P0 |
| Seguridad | Safe Browsing o lista mantenida; telemetría/crash opt-in | P1 |
| Empresa | SSO/SAML/SCIM, políticas MDM/GPO, extensiones forzadas | P1 |
| Calidad | axe/a11y del Native, CWV de campo, E2E de instalación firmada | P1 |
| Producto | Windows estable, uninstall limpio, páginas de error propias 404/SSL | P2 |

## Requisitos de lanzamiento (checklist)
1. Instaladores firmados/notarizados macOS y Windows.
2. Feed de updates con actualización real verificada.
3. Legal firmado y ONE real.
4. `barry.juxa.io` con TLS/HSTS.
5. Checks de CI verdes y release reproducible (GCP).
6. Safe Browsing + telemetría opt-in + a11y medida.
7. Sitio con copy honesto y descarga pública verificada.
