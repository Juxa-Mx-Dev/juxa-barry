"use strict";

/**
 * Precisión de consulta de Barry Search (clean-room).
 *
 * Módulo puro, sin DOM ni red. Resuelve el caso que reportó el usuario:
 * escribir "you" y luego "tube" (o "yotube", "youtub", "you tube") debe llevar
 * a la entidad YouTube sin secuestrar la búsqueda libre.
 *
 * Reglas:
 * - Normaliza sin acentos ni mayúsculas y une tokens ("you tube" → "youtube").
 * - Empareja entidades conocidas por prefijo y por typo (Levenshtein ≤ 2).
 * - "you" es ambiguo: sugiere YouTube pero conserva la consulta original.
 * - No corrige en silencio consultas ambiguas; expone `sugerencia` y `original`.
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.BarryPrecision = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const ENTIDADES = [
    { id: "youtube", titulo: "YouTube", url: "https://www.youtube.com/", host: "youtube.com", alias: ["yt"] },
    { id: "google", titulo: "Google", url: "https://www.google.com/", host: "google.com", alias: [] },
    { id: "gmail", titulo: "Gmail", url: "https://mail.google.com/", host: "mail.google.com", alias: ["correo google"] },
    { id: "facebook", titulo: "Facebook", url: "https://www.facebook.com/", host: "facebook.com", alias: ["fb"] },
    { id: "instagram", titulo: "Instagram", url: "https://www.instagram.com/", host: "instagram.com", alias: ["ig", "insta"] },
    { id: "whatsapp", titulo: "WhatsApp", url: "https://web.whatsapp.com/", host: "web.whatsapp.com", alias: ["whats", "wasap", "wsp"] },
    { id: "tiktok", titulo: "TikTok", url: "https://www.tiktok.com/", host: "tiktok.com", alias: [] },
    { id: "linkedin", titulo: "LinkedIn", url: "https://www.linkedin.com/", host: "linkedin.com", alias: [] },
    { id: "x", titulo: "X", url: "https://x.com/", host: "x.com", alias: ["twitter"] },
    { id: "github", titulo: "GitHub", url: "https://github.com/", host: "github.com", alias: [] },
    { id: "wikipedia", titulo: "Wikipedia", url: "https://www.wikipedia.org/", host: "wikipedia.org", alias: ["wiki"] },
    { id: "amazon", titulo: "Amazon", url: "https://www.amazon.com.mx/", host: "amazon.com.mx", alias: ["amzn"] },
    { id: "mercadolibre", titulo: "Mercado Libre", url: "https://www.mercadolibre.com.mx/", host: "mercadolibre.com.mx", alias: ["mercado libre", "meli"] },
    { id: "netflix", titulo: "Netflix", url: "https://www.netflix.com/", host: "netflix.com", alias: [] },
    { id: "spotify", titulo: "Spotify", url: "https://open.spotify.com/", host: "open.spotify.com", alias: [] },
    { id: "juxa", titulo: "JUXA", url: "https://juxa.io/", host: "juxa.io", alias: [] },
    { id: "jxmail", titulo: "JXMail", url: "https://jxmail.juxa.io/", host: "jxmail.juxa.io", alias: [] },
    { id: "barry", titulo: "Barry", url: "https://barry.juxa.io/", host: "barry.juxa.io", alias: [] },
    { id: "dof", titulo: "DOF", url: "https://www.dof.gob.mx/", host: "dof.gob.mx", alias: ["diario oficial de la federación", "diario oficial"] },
    { id: "sat", titulo: "SAT", url: "https://www.sat.gob.mx/", host: "sat.gob.mx", alias: ["servicio de administración tributaria"] },
    { id: "ine", titulo: "INE", url: "https://www.ine.mx/", host: "ine.mx", alias: ["instituto nacional electoral"] },
    { id: "cndh", titulo: "CNDH", url: "https://www.cndh.org.mx/", host: "cndh.org.mx", alias: ["comisión nacional de los derechos humanos"] },
    { id: "banxico", titulo: "Banxico", url: "https://www.banxico.org.mx/", host: "banxico.org.mx", alias: ["banco de méxico"] },
    { id: "profeco", titulo: "Profeco", url: "https://www.profeco.gob.mx/", host: "profeco.gob.mx", alias: ["procuraduría federal del consumidor"] },
    { id: "imss", titulo: "IMSS", url: "https://www.imss.gob.mx/", host: "imss.gob.mx", alias: ["instituto mexicano del seguro social"] },
    { id: "issste", titulo: "ISSSTE", url: "https://www.issste.gob.mx/", host: "issste.gob.mx", alias: ["instituto de seguridad y servicios sociales de los trabajadores del estado"] },
    { id: "inegi", titulo: "INEGI", url: "https://www.inegi.org.mx/", host: "inegi.org.mx", alias: ["instituto nacional de estadística y geografía"] },
    { id: "inai", titulo: "INAI", url: "https://www.inai.org.mx/", host: "inai.org.mx", alias: ["instituto nacional de transparencia, acceso a la información y protección de datos personales"] },
    { id: "condusef", titulo: "Condusef", url: "https://www.condusef.gob.mx/", host: "condusef.gob.mx", alias: ["comisión nacional para la protección y defensa de los usuarios de servicios financieros"] },
    { id: "cofepris", titulo: "Cofepris", url: "https://www.gob.mx/cofepris", host: "gob.mx", alias: ["comisión federal para la protección contra riesgos sanitarios"] },
    { id: "diputados", titulo: "Cámara de Diputados", url: "https://www.diputados.gob.mx/", host: "diputados.gob.mx", alias: ["cámara de diputados", "diputados"] },
    { id: "senado", titulo: "Senado de la República", url: "https://www.senado.gob.mx/", host: "senado.gob.mx", alias: ["cámara de senadores", "senado de la república", "senado"] },
    { id: "presidencia", titulo: "Presidencia de la República", url: "https://www.gob.mx/presidencia", host: "gob.mx", alias: ["presidencia de la república", "presidente de la república"] },
    { id: "economia", titulo: "Secretaría de Economía", url: "https://www.gob.mx/se", host: "gob.mx", alias: ["secretaría de economía"] },
    { id: "salud", titulo: "Secretaría de Salud", url: "https://www.gob.mx/salud", host: "gob.mx", alias: ["secretaría de salud"] },
    { id: "conahcyt", titulo: "Conahcyt", url: "https://conahcyt.mx/", host: "conahcyt.mx", alias: ["conacyt", "consejo nacional de humanidades, ciencias y tecnologías"] },
    { id: "guardia", titulo: "Guardia Nacional", url: "https://www.gob.mx/guardia-nacional", host: "gob.mx", alias: ["guardia nacional"] },
    { id: "sre", titulo: "Secretaría de Relaciones Exteriores", url: "https://www.gob.mx/sre", host: "gob.mx", alias: ["secretaría de relaciones exteriores", "cancillería"] },
    { id: "fgr", titulo: "Fiscalía General de la República", url: "https://www.gob.mx/fgr", host: "gob.mx", alias: ["fiscalía general de la república"] },
    { id: "shcp", titulo: "SHCP", url: "https://www.gob.mx/shcp", host: "gob.mx", alias: ["secretaría de hacienda y crédito público"] },
    { id: "scjn", titulo: "SCJN", url: "https://www.scjn.gob.mx/", host: "scjn.gob.mx", alias: ["suprema corte", "suprema corte de justicia", "suprema corte de justicia de la nación"] },
    { id: "corteidh", titulo: "Corte IDH", url: "https://www.corteidh.or.cr/", host: "corteidh.or.cr", alias: ["corte interamericana", "corte interamericana de derechos humanos"] },
  ];

  function normalizar(texto) {
    return String(texto ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function unirTokens(texto) {
    return normalizar(texto).replace(/\s+/g, "");
  }

  /** Distancia de Levenshtein acotada; corta en `max` para no gastar de más. */
  function levenshtein(a, b, max = 2) {
    const s = String(a ?? "");
    const t = String(b ?? "");
    if (s === t) return 0;
    if (Math.abs(s.length - t.length) > max) return max + 1;
    let anterior = Array.from({ length: t.length + 1 }, (_, i) => i);
    for (let i = 1; i <= s.length; i += 1) {
      const actual = [i];
      let filaMin = i;
      for (let j = 1; j <= t.length; j += 1) {
        const costo = s[i - 1] === t[j - 1] ? 0 : 1;
        const valor = Math.min(anterior[j] + 1, actual[j - 1] + 1, anterior[j - 1] + costo);
        actual.push(valor);
        if (valor < filaMin) filaMin = valor;
      }
      if (filaMin > max) return max + 1;
      anterior = actual;
    }
    return anterior[t.length];
  }

  function candidatos(entidad) {
    return [entidad.id, entidad.titulo, ...(entidad.alias || [])].map(normalizar);
  }

  /**
   * Devuelve la entidad que corresponde a la consulta.
   * - Exacta o alias exacto: confianza "exacta".
   * - Prefijo (≥4 letras) o typo ≤2: confianza "probable".
   * - "you" queda "sugerencia": no se fuerza como navegación.
   */
  function entidadDe(query) {
    const original = String(query ?? "").trim();
    const n = normalizar(original);
    if (!n) return null;
    const unida = unirTokens(original);

    for (const entidad of ENTIDADES) {
      for (const c of candidatos(entidad)) {
        const cu = c.replace(/\s+/g, "");
        if (n === c || unida === cu) {
          return { ...entidad, confianza: "exacta", original };
        }
      }
    }

    // La consulta empieza con el nombre/alias de la entidad: "sat facturación".
    let inicio = null;
    for (const entidad of ENTIDADES) {
      for (const c of candidatos(entidad)) {
        if (!c || !n.startsWith(`${c} `)) continue;
        if (!inicio || c.length > inicio.largo) inicio = { entidad, largo: c.length };
      }
    }
    if (inicio) return { ...inicio.entidad, confianza: "exacta", original };

    // Prefijo: "you" → youtube, "you tube" → youtube, "gma" → gmail.
    let mejor = null;
    for (const entidad of ENTIDADES) {
      for (const c of candidatos(entidad)) {
        const cu = c.replace(/\s+/g, "");
        if (cu.length >= 4 && cu.startsWith(unida) && unida.length >= 3) {
          const fuerza = unida.length / cu.length;
          if (!mejor || fuerza > mejor.fuerza) mejor = { entidad, fuerza };
        }
      }
    }
    if (mejor) {
      const confianza = unida.length >= 6 ? "probable" : "sugerencia";
      return { ...mejor.entidad, confianza, original };
    }

    // Typo: "yotube", "youtub", "whatsap".
    for (const entidad of ENTIDADES) {
      for (const c of candidatos(entidad)) {
        const cu = c.replace(/\s+/g, "");
        if (cu.length < 4) continue;
        const d = levenshtein(unida, cu, 2);
        if (d <= 2) {
          return { ...entidad, confianza: "probable", original };
        }
      }
    }
    return null;
  }

  function intencion(query) {
    const entidad = entidadDe(query);
    if (entidad) return "navegacional";
    if (/\b(comprar|precio|cotizacion|contratar|reservar|plan)\b/.test(normalizar(query))) return "transaccional";
    if (/\b(cerca de mi|near me|ciudad|colonia)\b/.test(normalizar(query))) return "local";
    return "informacional";
  }

  /**
   * Autocomplete: entidades primero (exacta > prefijo > typo), luego el texto
   * libre. Cada item trae `tipo` para que el renderer pinte icono y badge.
   */
  function autocompletar(query, { limit = 5 } = {}) {
    const original = String(query ?? "").trim();
    const n = normalizar(original);
    if (!n) return [];
    const tope = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 5;
    const salida = [];
    const vistos = new Set();
    const agregar = (entidad, tipo) => {
      if (vistos.has(entidad.id)) return;
      vistos.add(entidad.id);
      salida.push({
        tipo,
        texto: entidad.titulo,
        url: entidad.url,
        host: entidad.host,
        entidad: entidad.id,
      });
    };

    for (const entidad of ENTIDADES) {
      const c = candidatos(entidad);
      if (c.some((x) => x === n || x.replace(/\s+/g, "") === unirTokens(original))) {
        agregar(entidad, "entidad");
      }
    }
    for (const entidad of ENTIDADES) {
      const c = candidatos(entidad);
      if (c.some((x) => x.length >= 4 && x.replace(/\s+/g, "").startsWith(unirTokens(original)) && unirTokens(original).length >= 3)) {
        agregar(entidad, "entidad");
      }
    }
    for (const entidad of ENTIDADES) {
      const c = candidatos(entidad);
      if (c.some((x) => x.length >= 4 && levenshtein(unirTokens(original), x.replace(/\s+/g, ""), 2) <= 2)) {
        agregar(entidad, "entidad");
      }
    }
    if (salida.length < tope) {
      salida.push({ tipo: "buscar", texto: original, consulta: original });
    }
    return salida.slice(0, tope);
  }

  return {
    ENTIDADES,
    normalizar,
    unirTokens,
    levenshtein,
    entidadDe,
    intencion,
    autocompletar,
  };
});
