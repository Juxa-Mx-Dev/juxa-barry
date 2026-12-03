# Barry Search — Precisión semántica y visual (investigación + ingeniería inversa)

## Problema reportado
Escribir `you` y luego `tube` no detecta YouTube; la búsqueda se queda en resultados
literales o nada. El motor no corrige, no completa entidades y no tolera typos. Visualmente
los resultados se sienten planos frente a Google/YouTube/Bing.

## Cómo lo resuelven los buscadores (público, sin copiar código)
1. **Normalización**: minúsculas, sin acentos, colapso de espacios, unión de tokens
   (`you tube` → `youtube`). Es determinista y barato.
2. **Entidad/navegacional**: un diccionario de entidades (YouTube, Gmail, WhatsApp…)
   con *prefix match* y *typo match* (Levenshtein/Damerau ≤1–2) para llevar al sitio
   oficial. Google resuelve `you` → youtube.com sin esperar el espacio.
3. **Autocomplete**: prefijo + popularidad + entidades + historial local; el orden es
   entidad exacta > prefijo > historial > consulta libre.
4. **Intención**: navegacional (entidad), informacional, transaccional, local. Cambia el
   orden y las features del SERP, no solo el texto.
5. **Ranking**: relevancia léxica (BM25-like) + autoridad + frescura + diversidad.
   La entidad exacta gana; el resto se ordena por coincidencia y confianza.
6. **Visual**: densidad con aire, tipografía clara, snippet con término resaltado,
   favicon del dominio, tarjetas con hover sutil, tabs claros, skeleton en carga.
7. **Tolerancia**: nunca corregir en silencio una consulta ambigua; ofrecer
   "Mostrando resultados para X · Buscar Y" y mantener la consulta original.

## Decisiones para Barry (clean-room)
- Nuevo módulo puro `src/search-precision.js`: normalización, unión de tokens,
  Levenshtein acotado, entidades, alias, intención y autocomplete.
- `search-ranking.js` usa la entidad corregida para el sitio oficial y para la señal
  navegacional; no cambia el ranking del resto salvo el boost de entidad exacta.
- `omnibox-suggestions.js` antepone entidades (con ícono de sitio) al historial.
- Visual en `search.html`: tarjetas, favicon, snippet resaltado, tabs, hover, skeleton,
  responsive y modo oscuro; sin copiar el layout de ningún motor.

## Criterios de aceptación
- `you`, `youtube`, `youtub`, `yotube`, `you tube` → entidad YouTube (sitio oficial).
- `whats`, `fb`, `ig`, `yt`, `gmail` → alias correctos.
- Ambiguous: `you` mantiene la búsqueda libre además de la sugerencia.
- Tests puros + E2E con captura; sin regresiones en ranking existente.
