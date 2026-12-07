# Barry vs navegadores — benchmark de lanzamiento (2026-12-03)

## E2E del sitio y descarga (en vivo)
| Check | Resultado |
|---|---|
| Home staging | 200, 1,218 ms, título/h1 correctos, 3 CTA de descarga, sin errores de consola |
| `/developers/` | 200, 697 ms, formulario con 31 campos, título propio |
| Enlace de descarga | `releases/latest` 200 (1 redirect) |
| Asset DMG | 123,401,020 B (v0.1.1) |
| Mobile 390 | sin overflow horizontal |
| Consola | 0 errores |

## Benchmark funcional (público)
| Capacidad | Barry | Chrome | Edge | Brave | Comet |
|---|---|---|---|---|---|
| Buscador propio | Sí (Barry Search) | Google | Bing | Brave | Perplexity |
| IA con citas | Sí (JX-1, abstención) | Gemini | Copilot | Leo | Comet Assistant |
| Bloqueo phishing | Sí (motor propio) | Safe Browsing | SmartScreen | Shields | — |
| Ads con consentimiento | Sí (JUXA ADS) | Perfilado | Perfilado | Opt-in | — |
| Perfiles aislados | Sí | Sí | Sí | Sí | Sí |
| Bóveda | Sí (safeStorage) | Sí | Sí | Sí | Sí |
| Extensiones | Runtime local (sin tienda) | Web Store | Store | Store | Parcial |
| Empresa (SSO/MDM) | Pendiente | Sí | Sí | Parcial | No |
| Firmado/notarizado | Pendiente | Sí | Sí | Sí | Sí |
| Windows | Sí (NSIS) | Sí | Sí | Sí | Sí |

## Estrés (staging)
- ADS serving: 20/20 OK, p50 **483 ms**, p95 **518 ms**, 0 errores.
- Sitio: home 1.2 s, developers 0.7 s (red local, no campo).

## Gaps de lanzamiento (vs competencia)
1. Firma/notarización y SmartScreen (bloquea doble clic).
2. SSO/SAML/SCIM y políticas MDM.
3. Safe Browsing con actualización en tiempo real (hoy lista propia cada 6 h).
4. Tienda/firma de extensiones.
5. CWV de campo (no hay CrUX propio).

## Diferenciador
Barry no manda a Google: busca con motor propio, responde con citas o se abstiene, bloquea
phishing sin perfilarte y solo muestra anuncios si los eliges. Todo en una app ligera.
