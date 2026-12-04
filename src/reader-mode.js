"use strict";

/**
 * Barry Reader — modo lectura (clean-room, sin dependencias).
 *
 * Extrae título, autor y contenido de un documento HTML con heurísticas
 * propias (no se copia Readability.js, DDG ni Chrome) y genera una vista
 * legible. Es heurístico por diseño: los resultados se muestran con el
 * origen visible y el usuario siempre puede volver a la página original.
 *
 * Funciones puras sobre cadenas: se prueban en `reader-mode.test.js`.
 */

const TAGS_BLOQUE = ["script", "style", "noscript", "iframe", "nav", "header", "footer", "aside", "form", "select", "template", "svg", "button", "input"];

const TAGS_PERMITIDOS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li",
  "pre", "code", "a", "img", "br", "em", "strong", "b", "i", "figure",
  "figcaption", "hr", "table", "thead", "tbody", "tr", "th", "td", "span",
]);

function escapar(texto) {
  return String(texto == null ? "" : texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function quitarComentarios(html) {
  return String(html || "").replace(/<!--[\s\S]*?-->/g, "");
}

function quitarBloques(html) {
  let resultado = String(html || "");
  for (const tag of TAGS_BLOQUE) {
    const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    resultado = resultado.replace(regex, " ");
  }
  return resultado;
}

function primerCoincidencia(html, regex) {
  const m = String(html || "").match(regex);
  return m ? m[1] : null;
}

function decodificarEntidades(texto) {
  return String(texto || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'");
}

function extraerTitulo(html) {
  const delTitle = primerCoincidencia(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  if (delTitle && delTitle.trim()) return decodificarEntidades(delTitle).trim().replace(/\s+/g, " ");
  const delH1 = primerCoincidencia(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (delH1) return decodificarEntidades(delH1.replace(/<[^>]+>/g, "")).trim().replace(/\s+/g, " ");
  return "";
}

function extraerAutor(html) {
  const metaAutor = primerCoincidencia(
    html,
    /<meta[^>]+(?:name|property)=["'](?:author|article:author|byline)["'][^>]*content=["']([^"']+)["'][^>]*>/i,
  ) || primerCoincidencia(
    html,
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["'](?:author|article:author|byline)["'][^>]*>/i,
  );
  if (metaAutor) return decodificarEntidades(metaAutor).trim();
  const relAuthor = primerCoincidencia(html, /<a[^>]+rel=["']author["'][^>]*>([\s\S]*?)<\/a>/i);
  if (relAuthor) return decodificarEntidades(relAuthor.replace(/<[^>]+>/g, "")).trim();
  const firma = primerCoincidencia(html, /\b(?:por|by|author)\s*[:]?\s*([A-ZÁÉÍÓÚÑÜ][\wÁÉÍÓÚÑÜáéíóúñü. '-]{2,40})/i);
  return firma ? firma.trim() : "";
}

function candidatoContenido(html) {
  const articulo = primerCoincidencia(html, /<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articulo) return articulo;
  const main = primerCoincidencia(html, /<main[^>]*>([\s\S]*?)<\/main>/i);
  if (main) return main;
  const roleMain = primerCoincidencia(html, /<[^>]+role=["']main["'][^>]*>([\s\S]*?)<\/(?:div|section|main)>/i);
  if (roleMain) return roleMain;
  return html;
}

function sanearHtml(html) {
  let resultado = String(html || "");
  resultado = quitarComentarios(resultado);
  // Elimina atributos de eventos y javascript: en href/src.
  resultado = resultado.replace(/\son\w+\s*=\s*"[^"]*"/gi, "");
  resultado = resultado.replace(/\son\w+\s*=\s*'[^']*'/gi, "");
  // Conserva solo etiquetas permitidas.
  resultado = resultado.replace(/<\/?([a-zA-Z0-9-]+)(?:\s[^>]*)?>/g, (todo, nombre) => {
    const tag = nombre.toLowerCase();
    if (!TAGS_PERMITIDOS.has(tag)) return "";
    return todo;
  });
  // Limpia atributos: href/src/alt para a/img; el resto fuera.
  resultado = resultado.replace(/<a\s+[^>]*>/gi, (a) => {
    const href = primerCoincidencia(a, /\shref\s*=\s*("([^"]*)"|'([^']*)')/i);
    const valor = href ? (href[2] || href[3] || "") : "";
    if (/^\s*javascript:/i.test(valor)) return "<a>";
    return href ? `<a href="${escapar(valor)}">` : "<a>";
  });
  resultado = resultado.replace(/<img\s+[^>]*>/gi, (img) => {
    const src = primerCoincidencia(img, /\ssrc\s*=\s*("([^"]*)"|'([^']*)')/i);
    const alt = primerCoincidencia(img, /\salt\s*=\s*("([^"]*)"|'([^']*)')/i);
    const valorSrc = src ? (src[2] || src[3] || "") : "";
    const valorAlt = alt ? (alt[2] || alt[3] || "") : "";
    if (!valorSrc || /^\s*javascript:/i.test(valorSrc)) return "";
    return `<img src="${escapar(valorSrc)}" alt="${escapar(valorAlt)}" loading="lazy" />`;
  });
  // Elimina etiquetas vacías sobrantes y normaliza espacios entre bloques.
  resultado = resultado.replace(/<(p|div|section|article|h[1-6]|li|ul|ol|blockquote|figure|pre)\s*>\s*<\/\1>/gi, "");
  return resultado;
}

function aTextoPlano(html) {
  return decodificarEntidades(String(html || "").replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hostDe(url) {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return "";
  }
}

/**
 * Extrae un artículo de un documento HTML.
 * @param {string} html
 * @param {{url?:string}} opciones
 */
function extraerArticulo(html, opciones = {}) {
  const sinComentarios = quitarComentarios(html);
  const sinBloques = quitarBloques(sinComentarios);
  const titulo = extraerTitulo(sinComentarios);
  const autor = extraerAutor(sinComentarios);
  const contenido = candidatoContenido(sinBloques);
  const htmlLimpio = sanearHtml(contenido);
  const texto = aTextoPlano(htmlLimpio);
  return {
    titulo,
    autor,
    html: htmlLimpio,
    texto,
    host: hostDe(opciones.url || ""),
    url: opciones.url || "",
  };
}

/** Genera un documento HTML completo del modo lectura (para data: URL o vista). */
function plantillaLector(articulo) {
  const a = articulo || {};
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapar(a.titulo || "Modo lectura")}</title><style>` +
    `:root{color-scheme:light dark}body{font:17px/1.65 system-ui,-apple-system,Segoe UI,sans-serif;max-width:42rem;margin:0 auto;padding:3rem 1.5rem;color:CanvasText;background:Canvas}` +
    `h1{line-height:1.2;font-size:1.9rem}img{max-width:100%;height:auto}a{color:LinkText}` +
    `.b-lector-meta{color:GrayText;font-size:.9rem;margin-bottom:2rem}` +
    `</style></head><body><h1>${escapar(a.titulo || "")}</h1>` +
    `<div class="b-lector-meta">${escapar([a.autor, a.host].filter(Boolean).join(" · ") || "Modo lectura")}</div>` +
    `<div>${a.html || "<p>Sin contenido extraíble.</p>"}</div></body></html>`;
}

module.exports = { extraerArticulo, sanearHtml, plantillaLector, aTextoPlano, extraerTitulo, extraerAutor };
