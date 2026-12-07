(() => {
  "use strict";
  if (window.__juxyWordCount) return;
  window.__juxyWordCount = true;

  const badge = document.createElement("div");
  badge.className = "juxy-wc-badge";
  badge.style.display = "none";
  document.documentElement.appendChild(badge);

  function mostrar() {
    const sel = window.getSelection();
    const texto = sel ? String(sel.toString() || "").trim() : "";
    if (!texto) { badge.style.display = "none"; return; }
    const palabras = texto.split(/\s+/).filter(Boolean).length;
    const chars = texto.replace(/\s/g, "").length;
    badge.textContent = `${palabras} ${palabras === 1 ? "palabra" : "palabras"} · ${chars} ${chars === 1 ? "carácter" : "caracteres"}`;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    badge.style.display = "block";
    badge.style.left = `${Math.max(8, Math.min(window.innerWidth - badge.offsetWidth - 8, rect.left))}px`;
    badge.style.top = `${Math.max(8, rect.top - badge.offsetHeight - 8)}px`;
  }
  function ocultar() {
    const sel = window.getSelection();
    if (!sel || !String(sel.toString() || "").trim()) badge.style.display = "none";
  }
  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (sel && String(sel.toString() || "").trim()) mostrar(); else badge.style.display = "none";
  });
  document.addEventListener("mouseup", mostrar);
  document.addEventListener("keyup", (e) => { if (e.shiftKey) mostrar(); });
  document.addEventListener("scroll", ocultar, { passive: true });
})();
