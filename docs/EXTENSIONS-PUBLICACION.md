# Contrato de publicación de extensiones Juxy (v1)

Aplica al catálogo remoto `GET {EXTENSIONS_URL}/extensions` (hoy
`juxa-service-barry-search`, ver `extensions-catalog/` allí). El cliente nunca
confía en el servicio: confía en la **firma**.

## Paquete
ZIP clásico (mismos límites de `docs/EXTENSIONS.md`) con `manifest.json` (MV3,
solo content scripts) en la raíz. `name` + `version` del manifest definen el id
(`ext_<slug>-<hash8(name)>`) y la versión. Máx. 20 MiB.

## Entrada del catálogo
```json
{
  "id": "ext_contador-de-seleccion-xxxxxxxx",
  "slug": "word-count", "nombre": "…", "descripcion": "…", "version": "1.0.0", "autor": "JUXA",
  "permisos": [],
  "runtime": { "min": "0.1.8", "max": "0.9.99" },
  "paquete": { "url": "/api/v1/extensions/<id>/download/<version>", "archivo": "…zip", "sha256": "<hex64>", "size": 1234 },
  "firma": { "alg": "ed25519", "keyId": "juxy-staging-1", "valor": "<base64>" },
  "publicado": "2026-12-07T00:00:00.000Z"
}
```
`runtime.min/max` son versiones de Juxy (`app.getVersion()`); `max` es opcional.

## Firma
Ed25519 sobre el texto UTF-8:
```
juxy-ext/1
id=<id>
version=<version>
sha256=<sha256 del ZIP>
size=<bytes>
runtimeMin=<min>
runtimeMax=<max o vacío>
```
El cliente verifica, en orden: entrada válida → compatibilidad de runtime →
URL HTTPS (o loopback), sin redirecciones → tamaño y sha256 → `keyId` en
`src/extensions/trusted-keys.js` → firma → validación completa del ZIP
(`ExtensionInstaller`) → que el manifest real coincida con id/versión firmados.
Cualquier fallo aborta sin instalar.

## Versionado y actualización
- Solo se instala si `version` > instalada (comparación numérica). Sin downgrade.
- El Marketplace muestra `Instalar`, `Actualizar a vX`, `Al día` o
  `Requiere otra versión de Juxy`. La actualización conserva activa/desactivada.
- No hay auto-actualización silenciosa: es una acción del usuario.

## Publicar (staging)
1. Secreto `JUXY_EXT_SIGNING_KEY_STAGING` (PEM PKCS8 Ed25519) y `JUXY_EXT_KEY_ID=juxy-staging-1`.
2. `node scripts/pack-extensions.js --out dist-extensions` (ZIP deterministas).
3. Copiar `dist-extensions/*` a `extensions-catalog/` de `juxa-service-barry-search` y desplegar.
4. Rotación: añadir nueva clave a `trusted-keys.js` en una versión de Juxy, firmar con ella, retirar la vieja después.
`--gen-key` genera un par nuevo. La privada nunca se commitea.
