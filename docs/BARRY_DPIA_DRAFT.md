# Barry by JUXA — DPIA / evaluación de impacto (borrador legal)

| Campo | Valor |
|---|---|
| Documento | `BARRY_DPIA_DRAFT.md` |
| Versión | 0.1 — borrador para revisión |
| Fecha de corte | 2026-12-03 |
| Alcance | Barry Native 0.1.0 (Electron), BARRY Panel (harness), BFF nativo y consumo de JUXA ADS v0.6 en staging |
| Responsable propuesto | JX Labs, S.A. de C.V. (`juxa.io`) |
| Estado | **Borrador operativo. No sustituye dictamen legal. No autoriza producción, ads reales, pagos reales ni firma de contratos.** |

> **Regla de este documento:** todo lo que no está verificado en código, en una
> fuente normativa oficial o en evidencia de staging se marca
> `[PENDIENTE: legal]` o `[PENDIENTE: verificación]`. Las cifras y plazos que
> aparecen son valores de implementación o borradores de producto, no dictamen
> legal ni benchmark.

## 1. Resumen ejecutivo

Barry es un navegador de trabajo con búsqueda propia, respuestas de IA,
contexto de página y una capa publicitaria separada. El tratamiento tiene tres
zonas con riesgos distintos:

1. **Datos locales del navegador** (historial, favoritos, contraseñas cifradas,
   perfiles, archivos conectados, tareas, extensiones, conversaciones de IA).
   La mayor parte vive solo en el dispositivo; el riesgo principal es acceso
   local, borrado incompleto y confusión del usuario sobre qué se sincroniza.
2. **Búsqueda, IA y `pageContext`** (consulta, fuentes, hasta 6,000 caracteres de
   texto visible de la página, historial reciente, `workspaceId`/`userId` de la
   sesión). Sale del dispositivo hacia el BFF del harness y, según configuración,
   hacia el proveedor de motor/IA. Es el flujo de mayor riesgo por contenido
   sensible, transferencias y retención del proveedor.
3. **Publicidad** (consentimiento, categoría contextual, sesión, eventos,
   ledger, facturas/CFDI draft, payout de creadores). JUXA ADS está diseñado sin
   PII de usuario final y con k≥5, pero el consentimiento todavía es
   declarativo, no hay CMP/TCF/GPP, no hay verificación de edad, no hay
   aislamiento por tenant exigido en el store y no hay flujo de borrado por
   sujeto. Esas brechas impiden considerar el piloto listo para datos reales.

**Conclusión del borrador:** el tratamiento puede describirse y acotarse, pero
**no está listo para producción ni para ads/pagos reales**. Antes de salir de
staging se requieren las decisiones legales de la §14 y los riesgos P0 de la
§13. El riesgo residual es **alto** hasta entonces.

## 2. Alcance, roles y límites

### 2.1 Superficies incluidas

| Superficie | Qué hace | Evidencia |
|---|---|---|
| Barry Native (Electron 0.1.0) | Búsqueda JUXA, AI Overview/Modo IA, `pageContext`, historial/favoritos/descargas, contraseñas locales cifradas, perfiles, archivos locales, tareas, emparejamiento, extensiones, deep links y cliente ADS staging | `package.json`, `src/main.js`, `src/renderer/search.html` |
| BARRY Panel (harness web) | UI de búsqueda/IA, cuenta JXMail enmascarada, banner de consentimiento ADS firmado, bloque patrocinado separado | `~/juxa-harness/src/core/barry`, `~/juxa-harness/src/ui/barry`, `docs/barry/BARRY_ONE_ADS_CONSENT_CONTRACT_2026-12-03.md` |
| BFF nativo del harness | `/api/v1/web/native/search`, `/fetch`, `/overview`, `/ai`; auth S2S/sesión, límites y reenvío de `pageContext` acotado | `~/juxa-harness/server/native-web.mjs` |
| JUXA ADS v0.6 (staging) | Serving, eventos, IVT, ledger, consentimiento, k≥5, billing interno, CFDI draft, payouts fase 1 | `~/juxa-ads` |

### 2.1.1 Superficies previstas (no todas implementadas en este corte)

| Superficie | Estado real | Implicación de privacidad | Decisión |
|---|---|---|---|
| JX BY JUXA (red profesional) | Slots deterministas `red_job.destacado`, `red_post`, `red_perfiles.plan_destacado`; `red_consent` obligatorio; sin targeting por usuario | Ads contextuales; riesgo de empleo/discriminación y de datos de perfil | `[PENDIENTE: legal]` |
| ZoKa / chat | **Previsto**, no implementado en Barry; el diseño de messaging habla de `chat_ai_sessions` y `chat_messages` con `metadata.ai` | Contenido de conversaciones, identidad de workspace y memoria de IA; requiere DPIA/aviso propio | `[PENDIENTE: legal/verificación]` |
| Video | Repo/superficie no localizado en este corte | Contenido, derechos de imagen, menores, monetización y medición | `[PENDIENTE: legal/verificación]` |
| Verticales (jobs, empleo, educación, viajes, hogar, etc.) | Allowlist de ADS; empleo permitido; vivienda/crédito/salud/finanzas bloqueados | Riesgo de discriminación y categorías sensibles; ver §5 | `[PENDIENTE: legal]` |

### 2.2 Fuera de alcance de este borrador

- Producción, ads reales, pagos/cobranza, timbrado CFDI, marketplace de
  extensiones, sincronización de perfiles y app móvil.
- Publicidad conductual o perfilado individual: el código actual no los
  implementa; este documento no los autoriza.
- Menores: no hay verificación de edad ni gating; se prohíbe servir ads a
  menores y se requiere decisión legal antes de cualquier superficie con
  menores.
- UE/Reino Unido/California: no hay lanzamiento declarado; si hay usuarios en
  esas jurisdicciones, aplican GDPR/ePrivacy/DSA/CCPA y las decisiones de la
  §14. `[PENDIENTE: legal]`

### 2.3 Roles propuestos

| Rol | Actor | Nota |
|---|---|---|
| Responsable (controller) | JX Labs, S.A. de C.V. | Para Barry, búsqueda/IA, cuenta y serving. Calificación exacta `[PENDIENTE: legal]`. |
| Encargado (processor) | JX Labs/harness/ADS como infraestructura interna | No hay contrato intragrupo formalizado en el repo. `[PENDIENTE: legal]` |
| Encargados/subprocesadores | Hosting (GCP/Cloud Run/Cloud SQL), proveedor de motor/IA, JXMail, JUXA ONE | Lista y contratos no verificados. `[PENDIENTE: legal]` |
| Terceros independientes | Anunciantes y creadores | Calificación (controller/joint controller) pendiente. `[PENDIENTE: legal]` |

### 2.4 Titulares de datos

| Titular | Datos típicos | Nota |
|---|---|---|
| Usuarios de Barry | Historial, favoritos, consultas, conversaciones, `pageContext`, consentimiento | No hay verificación de edad; se asume adulto `[PENDIENTE: legal]` |
| Cuenta JXMail/workspace | Email, `workspaceId`, plan, sesión | Identidad verificada por el BFF |
| Creadores | `creator_id`, ingresos, datos fiscales (futuro) | Sin contrato ni KYC vigente |
| Anunciantes/contactos | Datos de empresa, RFC, facturación | Datos de empresa, no consumidores |
| Terceros en `pageContext` | Texto de la página que puede incluir nombres, casos, salud, finanzas | No son usuarios de Barry; riesgo alto `[PENDIENTE: legal]` |
| Menores | Cualquier dato si el usuario es menor | Fuera de alcance; no hay gating `[PENDIENTE: legal]` |

## 3. Mapa de datos

### 3.1 Datos locales del dispositivo (Barry Native)

| Dato / categoría | Campos y origen | Almacenamiento | Finalidad | Base legal propuesta | Retención | Destinatarios | Riesgo / nota |
|---|---|---|---|---|---|---|---|
| Historial de navegación | `url`, `title`, `visitedAt`; solo HTTP(S), no incógnito | `userData/history-<perfil>.json`; tope 5,000 | Historial y sugerencias | Ejecución del servicio (GDPR 6(1)(b)); ePrivacy 5(3) por almacenamiento local `[PENDIENTE: legal]` | Hasta borrado por el usuario o desinstalación; sin TTL verificado | Solo dispositivo | Contenido sensible por URLs; no se sincroniza |
| Favoritos | `url`, `title`, `createdAt` | `userData/bookmarks-<perfil>.json`; tope 2,000 | Favoritos | Igual que historial | Hasta borrado/desinstalación | Solo dispositivo | Bajo |
| Descargas | Nombre, estado y progreso en memoria; archivo en carpeta del sistema | Memoria de sesión + archivo local | Descargar archivos | Ejecución del servicio | Archivo: la del sistema; metadatos: sesión | Solo dispositivo | El archivo puede contener datos sensibles |
| Contraseñas | `origin`, `username`, contraseña cifrada | `userData/passwords-<perfil>.json`; cifrado con `safeStorage` (Keychain/DPAPI/libsecret), modo 0600 | Autofill/gestión local | Consentimiento/ejecución; alto riesgo `[PENDIENTE: legal]` | Hasta borrado/desinstalación | Solo dispositivo | Sin sync; si el usuario pierde el llavero, no hay recuperación. No hay auditoría de acceso |
| Perfiles y particiones | `id`, nombre, `activeId`; cookies/localStorage/caché por partición | `userData/profiles.json` + partición `persist:barry-<id>` | Separar sesiones | Ejecución del servicio | Hasta borrado/desinstalación | Solo dispositivo | Aísla cookies, pero no es un límite de seguridad frente a malware local |
| Preferencias | Tema, motor, ajustes de UI | `userData/settings-<perfil>.json` | Preferencias | Ejecución del servicio | Hasta borrado | Solo dispositivo | Bajo |
| Archivos locales conectados | Ruta raíz, etiqueta, `consentAt`; nombres y contenido de texto bajo demanda | `userData/local-files.json` + lectura directa | Responder con archivos del usuario | Consentimiento por carpeta + ejecución `[PENDIENTE: legal]` | Hasta desconectar carpeta/desinstalar | Solo dispositivo; **no sube** | Bloquea `.env`, llaves, bases; no sigue symlinks; el contenido puede ser sensible |
| Tareas programadas | Tipo (`open_url`, `search`, `notify`), URL/consulta/mensaje, horario | `userData/scheduler.json`; máx. 200 | Automatización local | Ejecución del servicio | Hasta completar/cancelar/borrar | Solo dispositivo | Las consultas pueden revelar intereses |
| Identidad de emparejamiento | `deviceId` aleatorio `barry-dev-…` | `userData/device-pairing.json` | Emparejar dispositivo | Ejecución/consentimiento | Persistente hasta borrado | Se muestra/copia el usuario; no se envía solo | No es secreto; no autentica por sí mismo |
| Extensiones locales | `manifest.json`, archivos, content scripts, estado | `userData/extensions.json` + `userData/extensions/<id>/` | Extender el navegador | Consentimiento del usuario | Hasta desinstalar | Código de tercero en páginas | Riesgo de malware; el modelo de amenaza está en `docs/EXTENSIONS.md` |
| Conversaciones de IA locales | `id`, título, `updatedAt`, últimos 8 mensajes; hasta 20 conversaciones | `localStorage` `barry-ia-conv` (renderer) | Historial de chat | Ejecución/consentimiento | Hasta borrar almacenamiento/perfil; no hay “borrar todo” verificado `[PENDIENTE: verificación]` | Solo dispositivo | Puede contener datos sensibles; no va a ADS |
| Consentimiento ADS local | `barry-ads-consent=yes/no` | `localStorage` | Recordar decisión | Consentimiento | Hasta borrar almacenamiento | Solo dispositivo | **No es prueba server-side ni HMAC**; ver §4.1 |

### 3.2 Datos que salen del dispositivo (búsqueda, IA, panel)

| Dato / categoría | Campos y origen | Destino | Finalidad | Base legal propuesta | Retención | Destinatarios | Riesgo / nota |
|---|---|---|---|---|---|---|---|
| Consulta de búsqueda | `query` (≤128 caracteres en BFF), `count`, `vertical` | BFF `/api/v1/web/native/search` → motor | Buscar | Ejecución del servicio (6(1)(b)) `[PENDIENTE: legal]` | Caché en memoria de Barry (TTL corto); logs del BFF sin query | Proveedor de motor `[PENDIENTE: legal]` | Puede revelar salud, finanzas, legal, etc. |
| AI Overview | `query` + hasta 6 fuentes (título, URL, extracto ≤480) | BFF `/api/v1/web/native/overview` → cerebro/proveedor | Resumen con citas | Ejecución/consentimiento `[PENDIENTE: legal]` | Proveedor: `[PENDIENTE: legal]`; Barry no persiste el prompt | Proveedor de IA `[PENDIENTE: legal]` | Fuentes de terceros; el modelo puede alucinar; regla cite-or-abstain |
| Modo IA / chat | `query`, `history` (hasta 8 turnos en BFF; Barry envía los últimos 4 en el prompt directo), `pageContext` | BFF `/api/v1/web/native/ai` → cerebro | Responder con contexto | Ejecución; consentimiento específico para `pageContext` `[PENDIENTE: legal]` | Barry guarda conversación local; proveedor `[PENDIENTE: legal]` | Proveedor de IA `[PENDIENTE: legal]` | **Mayor riesgo:** el texto de la página puede contener datos sensibles |
| `pageContext` | `title` ≤200, `url` ≤2048, `text` ≤6,000; solo si el usuario pulsa “usar página” y la URL coincide con la pestaña activa | BFF → cerebro | Responder sobre la página | Consentimiento por uso + minimización `[PENDIENTE: legal]` | No persistido por Barry; proveedor `[PENDIENTE: legal]` | Proveedor de IA | No hay redacción automática de PII/sensibles verificada `[PENDIENTE: implementación]` |
| Identidad de sesión | `workspaceId` y `userId` (email de JXMail) | BFF; cabeceras `x-user-id`, `x-org-id`, `x-workspace-id` al cerebro | Cuota, tenant, autorización | Ejecución/consentimiento `[PENDIENTE: legal]` | Sesión/proveedor `[PENDIENTE: legal]` | JXMail/JUXA ONE/proveedor | El email es PII; el BFF usa la identidad verificada, no la del body |
| Cuenta JXMail en panel | `emailMasked` | BFF `/p/jxmail/api/me` | Mostrar cuenta | Ejecución | Sesión | JXMail | El panel no recibe cookies/tokens en renderer, según docs del harness |
| Consentimiento panel | `ads`, `personalization`, `decidedAt`, `tenantId`, `sessionId` en cookie firmada | Cookie `juxa_barry_consent_<hash>` | Probar decisión | Consentimiento + ePrivacy 5(3) | 180 días (`Max-Age`) | BFF | HMAC-SHA256 con secreto; no hay DB de auditoría ni revocación multi-dispositivo |
| Logs del BFF | `evento`, `accion`, `status`, `ms` | Cloud Logging/infra | Operación/seguridad | Interés legítimo/seguridad `[PENDIENTE: legal]` | `[PENDIENTE: legal]` | GCP | No incluye query en el log revisado; IP/UA de acceso pueden estar en logs de plataforma `[PENDIENTE: verificación]` |

### 3.3 Datos en JUXA ADS (staging)

| Dato / categoría | Campos y origen | Almacenamiento | Finalidad | Base legal propuesta | Retención | Destinatarios | Riesgo / nota |
|---|---|---|---|---|---|---|---|
| Identificador de sesión | `sessionId` recibido; se guarda **SHA-256** | `ad_serves.session_hash`, `events.session_hash`, `ad_holdouts.session_hash`, `consent_records.session_hash` | Anti-fraude, holdout, consentimiento | Consentimiento/interés legítimo `[PENDIENTE: legal]` | 24 h / 90 días / consentimiento sin purga | Nadie fuera de ADS | **No es HMAC por tenant** en el store actual, aunque el comentario de `consent.mjs` lo anuncie; Barry native no envía `sessionId`, así que puede quedar `NULL` y la celda se suprime en k≥5 `[PENDIENTE: implementación]` |
| Consentimiento | `tenant_id`, `surface`, `session_hash`, `consent_ads`, `personalization`, `consent_version`, `source`, `proof_hash`, `revoked_at` | `consent_records` | Probar y aplicar decisión | Consentimiento | **No se purga** actualmente `[PENDIENTE: legal]` | ADS/admin | `proof_hash` es opcional; sin CMP no prueba consentimiento válido |
| Serving | `ad_id`, `campaign_id`, `placement`, `origin`, `session_hash`, `tracking_token_hash`, `expires_at`, `clear_ecpm_micros` | `ad_serves` | Entrega y prueba | Ejecución/consentimiento | 24 h | ADS | Sin PII directa; el hash puede ser seudónimo |
| Eventos | `event_id`, tipo, `ad_id`, `campaign_id`, `session_id` (NULL), `session_hash`, `origin`, `valid`, `ivt_reason`, `charged_micros`, `billing_status`, `meta` acotada | `events` | Medición, IVT, ledger | Ejecución/interés legítimo | 90 días | ADS | `meta` no copia metadata arbitraria; no hay PII directa |
| Holdout | `campaign_id`, `placement`, `session_hash` | `ad_holdouts` | Medir supresión | Interés legítimo/consentimiento | 90 días | ADS | No mide causalidad |
| Ledger | `campaign_id`, tipo, `amount_micros`, `currency`, `event_id`, `idempotency_key` | `ledger` | Cobro interno/conciliación | Ejecución/obligación legal | No se purga; plazo `[PENDIENTE: legal]` | Admin/billing | Evidencia financiera; no PII |
| Anunciantes/campañas | Nombre, token hash, RFC, régimen fiscal, país, términos, estado de contrato, creatividad, presupuesto, vuelo | `advertisers`, `campaigns` | Operar campañas | Ejecución | Mientras dure la relación | Admin/anunciante | Datos de empresa; el token es credencial |
| Billing/CFDI draft | Facturas, items, vínculos ledger, emisor/receptor, RFC, régimen, uso, método/forma de pago | `billing_*`, `cfdi_drafts` | Facturación interna y revisión fiscal | Obligación legal/contractual | No se purga; plazo fiscal `[PENDIENTE: legal]` | Admin/fiscal | Datos fiscales de empresa; **no timbra** |
| Make-good | Crédito, motivo, estado, nota | `make_good_credits` | Ajuste operativo | Ejecución | No se purga; plazo `[PENDIENTE: legal]` | Admin | No es movimiento bancario |
| Crédito prepagado | `amount_micros`, `kind`, `reason`, `idempotency_key` | `advertiser_credits` | Saldo operativo | Ejecución | No se purga; plazo `[PENDIENTE: legal]` | Admin | **No es pago real** |
| Creadores | `creator_id`, `source`, `gross/net`, fees, refunds, chargebacks, moneda | `creator_ledger` | Saldo de creador | Ejecución/contractual | No se purga; plazo `[PENDIENTE: legal]` | Admin/creator | Sin RFC/W-9/W-8BEN ni retenciones |
| Payouts | `creator_id`, periodo, monto, moneda, estado, `railt`, `stamped` | `creator_payouts` | Reporte fase 1 | Ejecución | No se purga | Admin/creator | `pending`, `railt:null`, `stamped:false`; **no paga** |
| Tombstone | `subject_hash`, `scope`, `deleted_at`, `reason` | `subject_tombstones` | Memoria de borrado | Obligación legal | `[PENDIENTE: legal]` | ADS | **No hay endpoint ni flujo que lo use** `[PENDIENTE: implementación]` |
| Kill switch / retención | Eventos de apagado; corridas de purga | `kill_switch_events`, `retention_runs` | Auditoría operativa | Interés legítimo/obligación | `[PENDIENTE: legal]` | Admin | No contiene PII |

### 3.4 Destinatarios y subprocesadores conocidos

| Proveedor / destinatario | Servicio | Datos que podría ver | Contrato / transferencia |
|---|---|---|---|
| GCP (Cloud Run / Cloud SQL / Cloud Logging) | Hosting del harness, BFF y ADS staging | Requests, logs de plataforma, base de datos | DPA/SCC/TIA `[PENDIENTE: legal]` |
| Proveedor de motor/IA (configurado por `DEEPSEEK_BASE_URL`; Barry directo usa DeepSeek) | Búsqueda, overview y chat | Query, fuentes, `pageContext`, identidad de sesión | Contrato, región y retención `[PENDIENTE: legal]` |
| JXMail | Identidad/cuenta y plan | Email enmascarado, `workspaceId`, cookie de sesión | DPA intragrupo `[PENDIENTE: legal]` |
| JUXA ONE | Entitlements/metering | `tenantId`/plan | DPA intragrupo `[PENDIENTE: legal]` |
| Anunciantes | Campañas y reportes | Solo agregados k≥5; no datos individuales | Advertiser IO `[PENDIENTE: legal]` |
| Creadores | Ingresos/payouts | `creator_id`, saldo; no datos de usuarios finales | Creator Terms `[PENDIENTE: legal]` |

No se identificaron otros subprocesadores en el código revisado. Cualquier
proveedor nuevo debe añadirse antes de usarse. `[PENDIENTE: verificación]`

### 3.5 Lo que el código declara que **no** recoge

- ADS no persiste correo, nombre de usuario, IP, user-agent, contenido de
  mensajes, consultas, documentos, contactos ni datos de CRM. El servicio no lee
  JXMail/Docs/CRM. Evidencia: `~/juxa-ads/README.md` y `service/postgres-store.mjs`.
- Barry no sincroniza contraseñas ni historial a un backend; el historial y los
  favoritos son archivos locales por perfil.
- El BFF revisado registra `evento/accion/status/ms`, no la query.
- **Límite:** el proxy/staging, Cloud Run, el proveedor de motor/IA y JXMail
  pueden registrar IP, user-agent, consultas o metadatos fuera de ADS. No está
  verificado su plazo ni su acceso. `[PENDIENTE: verificación]`

### 3.6 Necesidad y proporcionalidad (evaluación preliminar)

- **Necesidad:** cada categoría está ligada a una función solicitada: historial
  para navegar, contraseñas para autofill local, búsqueda/IA para responder,
  `pageContext` solo cuando el usuario lo activa, ADS para financiar el plan
  free. No hay analytics de producto ni perfilado conductual en el código
  revisado.
- **Minimización:** Barry guarda datos locales por perfil y no los sincroniza;
  ADS guarda hashes de sesión, no sesiones en claro, y no recibe la consulta.
  Los reportes son agregados k≥5.
- **Proporcionalidad:** la mayor parte del tratamiento es local o seudónimo; sin
  embargo, `pageContext` puede llevar datos sensibles completos y el
  consentimiento nativo no es verificable. Esas dos piezas no son proporcionales
  todavía y requieren redacción/consentimiento específico y un registro
  verificable. `[PENDIENTE: legal]`
- **Alternativas:** no enviar `pageContext` (solo URL/título), redactar
  entidades/PII en el cliente, procesar IA en un proveedor con retención cero, o
  limitar la función a usuarios que acepten explícitamente. `[PENDIENTE: legal]`

## 4. Consentimiento

### 4.1 Barry Native (estado real)

- El usuario activa/desactiva `barry-ads-consent` en `localStorage`; la UI
  muestra “Anuncios: sí/no”. Evidencia: `src/renderer/search.html:628-720`.
- Solo si el flag es `yes`, la app llama `start:web-ads` con `consent: true`.
  Luego el proceso main envía a ADS `consent: { ads: true, personalization:
  false }` **hardcodeado**. Evidencia: `src/main.js:2019-2062`.
- No hay registro server-side, HMAC, `decidedAt`, versión de política, prueba de
  identidad ni revocación global. Borrar `localStorage` borra la decisión local,
  pero no crea un registro de revocación.
- La UI nativa no envía `sessionId` en `webAds` (`search.html:694`); el handler
  lo acepta si viene (`payload?.sessionId`). Sin él, ADS no puede ligar la
  entrega a una sesión/consentimiento registrado y el anti-fraude pierde la
  correlación por sesión.
- **Riesgo:** el consentimiento nativo no es verificable ni auditable; no debe
  presentarse como CMP ni como consentimiento GDPR/LFPDPPP válido.
  `[PENDIENTE: legal]`

### 4.2 BARRY Panel / BFF (estado real)

Según `~/juxa-harness/docs/barry/BARRY_ONE_ADS_CONSENT_CONTRACT_2026-12-03.md`:

- `GET/POST /api/v1/barry/consent`; cookie `juxa_barry_consent_<hash>` con
  `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 180 días y `Secure` en HTTPS.
- Valor `base64url(JSON).HMAC-SHA256` con `JUXA_BARRY_CONSENT_SECRET` (fallback
  `INTERNAL_API_SECRET`). Sin secreto: `verified:false`, `consent:null`
  (fail-closed).
- Registro firmado: `v`, `tenantId`, `sessionId`, `ads`, `personalization`,
  `decidedAt`. Sin email, user id, IP ni user-agent. El tenant sale de la sesión
  verificada; una cookie de otro tenant/sesión se descarta.
- `personalization:true` exige `ads:true`; sin decisión no se pide slot ni se
  emite evento. Fallo del BFF = sin anuncios.
- **Límites:** no hay base de datos de auditoría, no hay retiro global
  multi-dispositivo; “Retirar” sobrescribe `ads:false` para esa sesión. No hay
  CMP de terceros, TCF/IAB ni gating de edad/país.

### 4.3 JUXA ADS (estado real)

- `POST /api/v1/ads/consent` registra `consent_records` con `session_hash`
  SHA-256, `tenant_id`, `surface`, `consent_ads`, `personalization`,
  `consent_version`, `source='surface'` y `proof_hash` opcional.
- `POST /api/v1/ads/consent/revoke` marca `revoked_at`; un registro revocado o
  `ads=false` bloquea serving y eventos aunque el body declare `true`
  (fail-closed). Evidencia: `service/postgres-store.mjs:127-146,864-905`.
- Sin registro se usa el booleano declarado; sin booleano no hay fill/evento.
- **Brechas:** el hash es SHA-256 sin sal/HMAC por tenant en el store actual
  (el comentario de `service/consent.mjs` dice que el HMAC “vive en el store”,
  pero no está implementado); `proof_hash` no se valida; no hay CMP/TCF/GPP;
  no hay firma de la superficie; no hay unión multi-dispositivo; no hay
  verificación de edad; `consent_records` no se purga. `[PENDIENTE: legal]`

### 4.4 CMP / TCF / GPP

No hay CMP propio ni integración con IAB TCF v2.3 o GPP. Si Barry/ADS operan en
UE/Reino Unido, el consentimiento publicitario requiere una base ePrivacy
(vid. Directiva 2002/58/CE, art. 5(3), fuente:
<https://eur-lex.europa.eu/eli/dir/2002/58/oj>) y, para publicidad personalizada,
consentimiento GDPR (art. 6(1)(a) y 7; fuente:
<https://eur-lex.europa.eu/eli/reg/2016/679/oj>). TCF v2.3 y GPP son marcos de
industria, no leyes; su adopción es una decisión de producto/legal:
<https://iabeurope.eu/tcf-for-vendors/> y
<https://iabtechlab.com/standards/global-privacy-platform/>. `[PENDIENTE: legal]`

Requisitos mínimos si se adopta CMP:

- propósitos y vendors granulares; “rechazar” tan fácil como “aceptar”; sin
  casillas premarcadas ni dark patterns (DSA art. 25 sobre diseño de interfaz,
  fuente: <https://eur-lex.europa.eu/eli/reg/2022/2065/oj>);
- TC String/GPP string verificable y versionada; registro de la decisión;
- revocación tan fácil como el consentimiento; propagación a ADS y al proveedor
  de IA si aplica;
- auditoría de cambios de política y de versión de consentimiento;
- multi-dispositivo y cuenta, si se promete “una sola decisión”.

### 4.5 Revocación y multi-dispositivo

| Ruta | Revocación | Multi-dispositivo | Prueba |
|---|---|---|---|
| Barry Native | Toggle local `barry-ads-consent=no`; no llama a `/consent/revoke` | No | Solo localStorage |
| Panel/BFF | POST consent con `ads:false`; sobrescribe cookie firmada | No; cookie por sesión/dispositivo | Cookie HMAC + `decidedAt` |
| ADS | POST `/consent/revoke`; `revoked_at` | No; `session_hash` por sesión | `consent_records` |
| CMP/TCF/GPP | No implementado | No | `[PENDIENTE: legal]` |

**Decisión pendiente:** ¿la unidad de consentimiento es sesión, dispositivo,
cuenta JXMail o persona? Unir dispositivos exige un identificador de sujeto
(riesgo de PII) o una cuenta autenticada. `[PENDIENTE: legal]`

### 4.6 Edad

- No hay verificación de edad ni flag `underage` implementado en ADS; el diseño
  de ROUND-06 lo menciona, pero no está en el código de serving. Barry no tiene
  age gate.
- DSA art. 26 prohíbe publicidad basada en perfilado que use categorías
  especiales; DSA art. 28 prohíbe publicidad basada en perfilado cuando se sabe
  con certeza razonable que el destinatario es menor y exige medidas de
  privacidad, seguridad y protección. GDPR art. 8 exige consentimiento parental
  para servicios de la sociedad de la información a menores (edad fijada por
  cada Estado, 13–16); COPPA aplica a menores de 13 en EE. UU. si el servicio
  está dirigido a ellos. Fuentes:
  <https://eur-lex.europa.eu/eli/reg/2022/2065/oj>,
  <https://eur-lex.europa.eu/eli/reg/2016/679/oj>,
  <https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa>.
- Para México, la LFPDPPP exige consentimiento y tratamiento especial para datos
  de menores; la redacción vigente y la autoridad deben verificarse:
  <https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf>. `[PENDIENTE: legal]`
- **Propuesta:** no servir ads en superficies declaradas para menores; age
  screen antes de ads; no perfilado de menores; excluir categorías dirigidas a
  menores; registrar la declaración sin inferir edad. La verificación de
  identidad/edad es una decisión legal separada. `[PENDIENTE: legal]`

## 5. Categorías sensibles

### 5.1 Estado del filtro

- ADS allowlist de piloto: `general`, `productividad`, `software`, `tecnologia`,
  `jobs`, `empleo`, `educacion`, `comercio`, `retail`, `viajes`, `hogar`,
  `servicios`, `marketing`, `rrhh`, `eventos`.
- ADS denylist: `legal`, `legal_services`, `salud`, `finanzas`, `credito`,
  `vivienda`, `menores`, `politica`, `religion`, `apuestas`, `alcohol`, `dating`.
- Barry clasifica localmente la consulta con una heurística y bloquea
  `legal`, `salud`, `finanzas` antes de pedir el slot. Evidencia:
  `src/main.js:1919-2024`.
- **Brecha:** la heurística de Barry no bloquea `vivienda`, `credito`, `empleo`,
  `menores`, `politica`, `religion`, `apuestas`, `alcohol` ni `dating`; una
  consulta sobre esos temas puede clasificarse como `general` y recibir un
  anuncio contextual. Además, la categoría es declarada por la superficie; ADS
  no ve la consulta ni puede verificarla.
- **Brecha:** `pageContext` puede contener datos de salud, finanzas, legal,
  orientación sexual, religión, etc. No hay redacción ni bloqueo por contenido
  antes de enviarlo al proveedor de IA. `[PENDIENTE: implementación]`

### 5.2 Verticales que requieren dictamen específico

| Vertical | Por qué es sensible | Estado actual | Control propuesto | Decisión |
|---|---|---|---|---|
| Vivienda | Riesgo de discriminación por origen, género, familia, discapacidad; reglas de publicidad de vivienda | `vivienda` está en denylist de ADS, pero Barry puede clasificar la consulta como `general`; el anuncio es contextual, no de vivienda | Bloquear ads en consultas de vivienda; no targeting por atributos protegidos; revisar creatividades | `[PENDIENTE: legal]` |
| Crédito | Oferta financiera, tasas, endeudamiento, publicidad engañosa; categoría sensible | `credito`/`finanzas` en denylist; Barry bloquea `finanzas` | Mantener bloqueo; si se abre, disclaimers, tasas representativas y revisión regulatoria | `[PENDIENTE: legal]` |
| Empleo | Discriminación laboral por edad, género, origen, discapacidad; `empleo`/`jobs` están en allowlist | **Ads de empleo pueden servirse**; Barry no lo bloquea | Revisar si el piloto debe excluir empleo; prohibir targeting por atributos protegidos; auditar creatividades | `[PENDIENTE: legal]` |
| Salud | Categoría especial GDPR art. 9; datos de salud | `salud` en denylist; Barry bloquea | Mantener fuera; no usar `pageContext` de salud para IA sin consentimiento explícito | `[PENDIENTE: legal]` |
| Finanzas | Categoría sensible; riesgo de fraude y publicidad engañosa | `finanzas` en denylist; Barry bloquea | Mantener fuera; no perfilado financiero | `[PENDIENTE: legal]` |

### 5.3 Marco normativo

- GDPR art. 9 prohíbe tratar categorías especiales salvo excepción; el
  consentimiento explícito es una de ellas (art. 9(2)(a)). Fuente:
  <https://eur-lex.europa.eu/eli/reg/2016/679/oj>. `[PENDIENTE: legal]`
- DSA art. 26 exige transparencia de parámetros y prohíbe publicidad basada en
  perfilado con categorías especiales; DSA art. 28 prohíbe publicidad basada en
  perfilado cuando se sabe con certeza razonable que el destinatario es menor.
  Fuente: <https://eur-lex.europa.eu/eli/reg/2022/2065/oj>. `[PENDIENTE: legal]`
- CCPA/CPRA define “sensitive personal information” (p. ej. salud, finanzas,
  origen racial/étnico, religión, orientación sexual, geolocalización precisa,
  credenciales) y da derecho a limitar su uso; los menores tienen reglas
  específicas de opt-in para venta/share. La aplicabilidad a JX Labs depende de
  umbrales. Fuente:
  <https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=CIV&division=3.&title=1.81.5.&part=4.&chapter=&article=>.
  `[PENDIENTE: legal]`
- LFPDPPP (México) distingue datos personales sensibles y exige consentimiento
  expreso; el aviso de privacidad y la autoridad vigente deben verificarse.
  Fuente: <https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf>.
  `[PENDIENTE: legal]`

## 6. k-anonimato

- `service/privacy.mjs` publica celdas (campaña × periodo) solo con **k ≥ 5
  sesiones distintas**; el mínimo es duro (`Math.max(5, ...)`) y no se puede
  bajar por configuración. Las celdas con k < 5 se suprimen y se reporta
  `suppressedCells`.
- No se exponen hashes de sesión, eventos individuales ni segmentos. El público
  no recibe gasto; el admin sí (`spendMicros`).
- **Límites:** k≥5 es una salvaguarda, no anonimización probada. Con periodos
  largos, campañas pequeñas, dimensiones finas o cruces con datos del
  anunciante, puede haber re-identificación o inferencia. No hay prueba de
  diferencialidad ni de privacidad diferencial. `[PENDIENTE: legal]`
- **Propuesta:** k más alto para verticales sensibles; prohibir cruces con datos
  del anunciante; limitar dimensiones; revisar celdas pequeñas a lo largo del
  tiempo; documentar el modelo de amenaza. `[PENDIENTE: legal]`

## 7. Aislamiento por tenant

- El esquema v4 agrega `tenant_id` a `ad_serves`, `events` y `ledger`, y
  `consent_records.tenant_id` es obligatorio. Evidencia:
  `~/juxa-ads/service/schema.sql:293-324`.
- **Pero** los inserts de serving/eventos no escriben `tenant_id` y el store no
  compara el tenant del evento con el de la entrega. El `tenantId` del request
  se usa para consentimiento, no como frontera de datos. Evidencia:
  `service/postgres-store.mjs:324-445, 447-700, 864-905`.
- **Riesgo:** un evento podría mezclar datos entre tenants; los reportes k≥5 no
  filtran por tenant; no hay prueba de aislamiento. Es un gap P0 antes de
  múltiples clientes. `[PENDIENTE: implementación]`
- **Propuesta:** derivar el tenant de la sesión/entrega (no del body), escribir
  `tenant_id` en todas las tablas, rechazar mismatch, filtrar reportes por
  tenant y probar negativos. `[PENDIENTE: legal/implementación]`

## 8. PII en logs

- ADS: el store no persiste IP/UA/email; los logs del servicio no se revisaron
  línea a línea. `[PENDIENTE: verificación]`
- BFF: el `log` revisado emite `evento`, `accion`, `status`, `ms`; no emite
  `query` ni `pageContext`. `~/juxa-harness/server/native-web.mjs:1320-1330`.
- Plataforma: Cloud Run/Cloud SQL/proxy pueden registrar IP, user-agent, ruta,
  status y latencia; el plazo y acceso no están documentados.
  `[PENDIENTE: verificación]`
- Proveedor de motor/IA: puede retener prompts/respuestas según su política; no
  hay DPA/SCC/TIA verificados. `[PENDIENTE: legal]`
- **Propuesta:** prohibir query/pageContext en logs; truncar IP; separar logs de
  seguridad de logs de producto; fijar retención; acceso por rol; pruebas de
  ausencia de PII. `[PENDIENTE: legal]`

## 9. Borrado y tombstone

- Barry: el usuario puede borrar historial (con confirmación), favoritos,
  contraseñas y tareas; el borrado de conversaciones de IA y de `localStorage`
  no tiene UI completa verificada. `[PENDIENTE: verificación]`
- ADS: `subject_tombstones` existe en el esquema, pero **no hay endpoint ni
  flujo** que borre por sujeto ni que consulte el tombstone al reingestar.
  Evidencia: `schema.sql:318-325`; no hay ruta en `service/app.mjs`.
- La purga por tiempo (`retention.mjs`) borra `ad_serves` 24 h, `events` 90 d y
  `ad_holdouts` 90 d; **no** borra `consent_records`, `creator_*`, `ledger`,
  facturas, CFDI ni make-good.
- **Riesgo:** no se puede atender un derecho de supresión/oposición en ADS con
  evidencia; el tombstone sin flujo es decorativo. `[PENDIENTE: legal]`
- **Propuesta:** endpoint de borrado con verificación de identidad, tombstone
  con hash salado, exclusión de ledger por obligación legal, registro de la
  solicitud y SLA; decidir si se borra o se anonimiza. `[PENDIENTE: legal]`

## 10. Retención

| Dato | Retención actual | Estado legal |
|---|---|---|
| Historial Barry | Hasta borrado/desinstalación; 5,000 entradas | `[PENDIENTE: legal]` |
| Favoritos | Hasta borrado; 2,000 | `[PENDIENTE: legal]` |
| Contraseñas | Hasta borrado; cifradas | `[PENDIENTE: legal]` |
| Conversaciones IA locales | Hasta borrar storage/perfil; 20 conversaciones | `[PENDIENTE: legal]` |
| Cookie consentimiento panel | 180 días | `[PENDIENTE: legal]` |
| `ad_serves` | 24 h | `[PENDIENTE: legal]` |
| `events` / `ad_holdouts` | 90 días | `[PENDIENTE: legal]` |
| `consent_records` | Sin purga | `[PENDIENTE: legal]` |
| `ledger` / billing / CFDI / make-good | Sin purga; mínimo operativo 24 meses en docs | `[PENDIENTE: legal]` |
| `creator_ledger` / `creator_payouts` | Sin purga | `[PENDIENTE: legal]` |
| Logs BFF/plataforma | `[PENDIENTE: verificación]` | `[PENDIENTE: legal]` |
| Backups | `[PENDIENTE: verificación]` | `[PENDIENTE: legal]` |

La ratificación de plazos, la purga de backups y el scheduler de plataforma son
decisiones legales/operativas pendientes. El job CLI y el endpoint admin ya
existen, pero no prueban cumplimiento por sí solos.

## 11. Creadores, reparto y payouts

- El borrador de producto (`~/juxa-barry-web/developers/index.html`) propone
  **70% creador / 30% JUXA** sobre ingresos netos, pago mensual y umbral mínimo
  de **USD 50**; el estado es `barry-creator-draft-2026-12`, sin pagos reales.
- `service/payout.mjs` implementa el cálculo: neto = gross − gateway − refunds −
  chargebacks; reparto 70/30 con `CREATOR_SHARE_BPS=7000`; umbral USD 50
  (`PAYOUT_THRESHOLD_MICROS`). Son supuestos de producto, no benchmark.
- `creator_payouts` fase 1 solo reporta: `status:"pending"`, `railt:null`,
  `stamped:false`; no hay pasarela, conciliación, retenciones ni comprobantes.
- **Fiscal:** el creador es responsable de sus impuestos según el borrador; JX
  Labs podría tener obligaciones de retención/reporte según país y modelo. No
  hay RFC/W-9/W-8BEN, KYC/AML, factura de creador ni dictamen fiscal.
  `[PENDIENTE: legal]`
- **Contrato:** no existen términos de creador firmados; el checkbox del portal
  es un borrador. Sin contrato no hay base para pagar, retener, repartir
  ingresos ni usar contenido. `[PENDIENTE: legal]`
- **Riesgo:** pagar sin KYC/fiscal/contrato puede violar obligaciones
  tributarias y de prevención de lavado; el 70/30 no es ejecutable sin contrato.
  `[PENDIENTE: legal]`

## 12. Contratos y documentos a redactar

| Documento | Partes | Para qué | Estado |
|---|---|---|---|
| Advertiser IO / orden de inserción | JX Labs ↔ anunciante | Campañas, placements, CPM/CPC, presupuesto, IVT/make-good, reportes k≥5, pago, cancelación, impuestos, responsabilidad, categorías prohibidas | No consta en el repo; `[PENDIENTE: legal]` |
| Creator Terms | JX Labs ↔ creador | Reparto 70/30, umbral USD 50, neto, chargebacks, impuestos, licencia de contenido, moderación, terminación, ley/jurisdicción | No consta en el repo; `[PENDIENTE: legal]` |
| DPA | JX Labs ↔ encargados/subprocesadores | Instrucciones, seguridad, subencargados, auditoría, borrado, brechas | No consta en el repo; `[PENDIENTE: legal]` |
| SCC + TIA | JX Labs ↔ proveedores fuera del EEE | Transferencias, medidas suplementarias, evaluación de impacto | No consta en el repo; `[PENDIENTE: legal]` |
| EULA Barry | JX Labs ↔ usuario | Licencia, datos locales, IA, límites, uso aceptable, actualizaciones, responsabilidad | No consta en el repo; `[PENDIENTE: legal]` |
| Aviso de privacidad / Privacy Notice | JX Labs ↔ titulares | Base legal, finalidades, derechos, retención, transferencias, contacto | No consta en el repo; `[PENDIENTE: legal]` |
| Cookie/local storage policy | JX Labs ↔ usuarios | Cookie de consentimiento, localStorage, ePrivacy | No consta en el repo; `[PENDIENTE: legal]` |
| Ad policy | JX Labs ↔ anunciantes/creadores | Categorías, creatividades, sensibles, menores, discriminación, transparencia | No consta en el repo; `[PENDIENTE: legal]` |
| Incident response / breach | Interno | Detección, contención, notificación 72 h GDPR, autoridades MX/CCPA | No consta en el repo; `[PENDIENTE: legal]` |
| Data subject request procedure | Interno | Acceso, rectificación, borrado, oposición, portabilidad, plazos | No consta en el repo; `[PENDIENTE: legal]` |
| Records of processing (Art. 30) | Interno | Inventario y base legal | Borrador en este documento |
| Subprocessor list | Interno/público | Proveedores, ubicación, servicio, contrato | No consta en el repo; `[PENDIENTE: legal]` |

La lista de contratos es un índice de trabajo; **ningún texto de cláusula de
este documento es una cláusula contractual**. La ausencia en el repo no prueba
que no exista un contrato externo; se marca para verificación. La redacción
final corresponde al razonador legal de JUXA. `[PENDIENTE: legal]`

## 13. Riesgos y mitigaciones

| ID | Riesgo | Prob. | Impacto | Nivel | Mitigación propuesta | Estado |
|---|---|---|---|---|---|---|
| R-01 | `pageContext` con datos sensibles enviado al proveedor de IA sin redacción | Alta | Alto | Crítico | Redacción local, aviso por uso, no persistir, DPA/SCC/TIA, proveedor con retención cero | `[PENDIENTE: legal/implementación]` |
| R-02 | Consentimiento nativo no verificable (localStorage) | Alta | Alto | Crítico | Migrar a consentimiento firmado server-side o CMP; registro y revocación | `[PENDIENTE: legal/implementación]` |
| R-03 | Sin verificación de edad; ads a menores | Media | Alto | Alto | Age gate, exclusión de superficies de menores, no perfilado | `[PENDIENTE: legal]` |
| R-04 | Sin CMP/TCF/GPP; consentimiento inválido UE/UK | Alta | Alto | Crítico | CMP o no operar esas jurisdicciones | `[PENDIENTE: legal]` |
| R-05 | Tenant isolation no aplicado | Media | Alto | Alto | Escribir/validar tenant, filtrar reportes, tests negativos | `[PENDIENTE: implementación]` |
| R-06 | Re-identificación por k≥5 en celdas pequeñas/longitudinales | Media | Medio | Medio | k más alto, límites de dimensiones, revisión | `[PENDIENTE: legal]` |
| R-07 | PII en logs de plataforma/proveedor | Media | Alto | Alto | Política de logs, truncado, retención, auditoría | `[PENDIENTE: legal/verificación]` |
| R-08 | Borrado/tombstone sin flujo | Alta | Alto | Alto | Endpoint de borrado, tombstone, SLA, evidencia | `[PENDIENTE: implementación]` |
| R-09 | Discriminación en ads de vivienda/empleo/crédito | Media | Alto | Alto | Excluir o revisar verticales; no targeting protegido; auditoría creativa | `[PENDIENTE: legal]` |
| R-10 | Payouts sin KYC/fiscal/contrato | Media | Alto | Alto | No pagar; contratos, KYC, RFC/W-8/W-9, retenciones | `[PENDIENTE: legal]` |
| R-11 | Contraseñas locales comprometidas por malware | Baja | Alto | Medio | safeStorage, modo 0600, no sync, educación; no hay recuperación | `[PENDIENTE: legal]` |
| R-12 | Extensiones de terceros maliciosas | Media | Alto | Alto | Firma/revisión de paquetes, permisos, sandbox; hoy no hay tienda | `[PENDIENTE: legal]` |
| R-13 | Transferencia internacional sin SCC/TIA | Alta | Alto | Crítico | DPA/SCC/TIA, lista de subprocesadores | `[PENDIENTE: legal]` |
| R-14 | Falta de aviso de privacidad y derechos | Alta | Alto | Crítico | Aviso, canal de derechos, procedimiento | `[PENDIENTE: legal]` |
| R-15 | CFDI/timbrado y tratamiento fiscal sin dictamen | Media | Alto | Alto | No timbrar; dictamen fiscal; PAC/CSD | `[PENDIENTE: legal/fiscal]` |

## 14. Decisiones que requieren firma legal

| ID | Decisión | Por qué bloquea | Responsable propuesto |
|---|---|---|---|
| D-01 | Base legal y aviso de privacidad de Barry (búsqueda, IA, datos locales) | Sin base y aviso no hay tratamiento lícito | Legal/DPO |
| D-02 | ¿Se puede enviar `pageContext` al proveedor de IA? Condiciones, redacción y retención | Puede contener categorías especiales y datos de terceros | Legal/DPO |
| D-03 | CMP/TCF/GPP: construir, comprar o no operar UE/UK | Sin CMP el consentimiento no es válido en esas jurisdicciones | Legal/Producto |
| D-04 | Edad mínima, age gate y prohibición de ads a menores | DSA/GDPR/COPPA/LFPDPPP | Legal/Producto |
| D-05 | Política de categorías sensibles (vivienda, crédito, empleo, salud, finanzas) | Discriminación y categorías especiales | Legal/Producto |
| D-06 | ¿k≥5 es suficiente? k por vertical, dimensiones y cruces | Re-identificación | Legal/Datos |
| D-07 | Estándar de prueba de consentimiento (HMAC, DB, multi-dispositivo) | Sin prueba no se defiende | Legal/Seguridad |
| D-08 | Aislamiento por tenant y contratos intragrupo | Mezcla de datos entre clientes | Legal/Seguridad |
| D-09 | Plazos de retención (ADS, consentimiento, ledger, facturas, logs, backups) | Sobre-retención/sub-retención | Legal/Fiscal |
| D-10 | Borrado/tombstone y SLA de derechos | Derecho de supresión | Legal/Seguridad |
| D-11 | Política de PII en logs y retención de logs | Fuga y minimización | Legal/Seguridad |
| D-12 | Subprocesadores, DPA/SCC/TIA y transferencias | Transferencia internacional | Legal/Compras |
| D-13 | Advertiser IO: términos, responsabilidad, make-good, pago, impuestos | Sin contrato no hay campaña | Legal/Finanzas |
| D-14 | Creator Terms: 70/30, USD 50, neto, chargebacks, licencia, terminación | Sin contrato no hay payout | Legal/Finanzas |
| D-15 | EULA Barry y límites de IA (no asesoría legal) | Responsabilidad y expectativas | Legal/Producto |
| D-16 | Tratamiento fiscal de CFDI, IVA, notas de crédito, neteo | Dictamen fiscal | Legal/Fiscal |
| D-17 | DSA/CCPA/LFPDPPP: aplicabilidad, transparencia y derechos | Multas y requisitos locales | Legal |
| D-18 | Incident response y notificación de brechas (72 h GDPR, MX, CCPA) | Obligaciones de notificación | Legal/Seguridad |
| D-19 | Uso de datos para mejorar modelos/analítica | Requiere base y opt-out | Legal/Producto |
| D-20 | Autorización de ads reales y pagos reales | Es la compuerta final | Legal/Dirección |

**Ninguna de estas decisiones está aprobada por este documento.** Las marcas
`[PENDIENTE: legal]` son el estado por defecto.

## 15. Aprobaciones

| Rol | Nombre | Fecha | Firma | Estado |
|---|---|---|---|---|
| Razonador legal JUXA | — | — | — | Pendiente |
| DPO / Privacidad | — | — | — | Pendiente |
| Seguridad | — | — | — | Pendiente |
| Finanzas / Fiscal | — | — | — | Pendiente |
| Producto Barry | — | — | — | Pendiente |
| Representante legal JX Labs | — | — | — | Pendiente |

## 16. Fuentes y trazabilidad

### 16.1 Código y documentos Barry (corte 2026-12-03)

- `package.json` — Barry Native 0.1.0.
- `src/main.js:77-78` — URL/llave del BFF; `:581-592` — `page:context`;
  `:1674-1716` — búsqueda; `:1765-1802` — IA vía BFF; `:1809-1900` — Modo IA
  con fallback directo; `:1935-1965` — overview; `:2019-2090` — ADS
  request/event; `:1491-1499`, `:2468-2498` — stores locales.
- `src/renderer/search.html:628-720` — consentimiento ADS local y carga de ad;
  `:1092-1130` — conversaciones IA en `localStorage`; `:1150-1157` —
  `pageContext`; `:1354` — envío de `pageContext`.
- `src/history-store.js`, `src/bookmarks-store.js`, `src/password-store.js`,
  `src/profile-store.js`, `src/local-files.js`, `src/scheduler.js`,
  `src/device-pairing.js` — almacenamiento local y límites.
- `docs/PRODUCT.md` — límites de producto (sin ads/perfilado en v1; ads solo con
  consentimiento y dictamen).
- `docs/EXTENSIONS.md` — modelo de amenaza de extensiones.

### 16.2 Harness/panel

- `~/juxa-harness/docs/barry/BARRY_ONE_ADS_CONSENT_CONTRACT_2026-12-03.md` —
  consentimiento HMAC, ONE, `pageContext` y gaps.
- `~/juxa-harness/server/native-web.mjs` — BFF de búsqueda/IA y log sin query.
- `~/juxa-harness/docs/barry/BARRY_PANEL_STATE.md` — estado del panel.

### 16.3 JUXA ADS

- `~/juxa-ads/docs/PILOTO-DPIA.md`, `docs/CONTRACT.md`, `docs/RETENTION.md`,
  `docs/BILLING-CFDI.md`.
- `~/juxa-ads/service/privacy.mjs`, `retention.mjs`, `consent.mjs`,
  `postgres-store.mjs`, `schema.sql`, `payout.mjs`.
- `~/juxa-ads/docs/ads/loop/ROUND-06.md`, `ROUND-09.md`, `ROUND-10.md`.

### 16.4 Normativa citada

- GDPR — Reglamento (UE) 2016/679:
  <https://eur-lex.europa.eu/eli/reg/2016/679/oj>.
- ePrivacy — Directiva 2002/58/CE:
  <https://eur-lex.europa.eu/eli/dir/2002/58/oj>.
- DSA — Reglamento (UE) 2022/2065:
  <https://eur-lex.europa.eu/eli/reg/2022/2065/oj>.
- CCPA/CPRA — Cal. Civ. Code §1798.100 y ss.:
  <https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=CIV&division=3.&title=1.81.5.&part=4.&chapter=&article=>.
- LFPDPPP (México), texto publicado por la Cámara de Diputados:
  <https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf>.
  La versión vigente, reformas y autoridad deben verificarse. `[PENDIENTE: verificación]`
- COPPA — FTC:
  <https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa>.
- SCC — Decisión de Ejecución (UE) 2021/914:
  <https://eur-lex.europa.eu/eli/dec_impl/2021/914/oj>.
- Schrems II — CJUE C-311/18:
  <https://curia.europa.eu/juris/liste.jsf?num=C-311/18>.
- TCF v2.3 — IAB Europe:
  <https://iabeurope.eu/tcf-for-vendors/>.
- GPP — IAB Tech Lab:
  <https://iabtechlab.com/standards/global-privacy-platform/>.

> Este documento es un borrador de trabajo. No es asesoría legal, no crea
> obligaciones contractuales y no autoriza el lanzamiento. La versión final debe
> ser revisada, corregida y firmada por el razonador legal de JUXA y por el
> representante legal de JX Labs.
