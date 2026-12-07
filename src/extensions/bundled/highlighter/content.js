(() => {
  "use strict";
  if (window.__juxyHighlighter) return;
  window.__juxyHighlighter = true;

  const pop = document.createElement("div");
  pop.className = "juxy-hl-pop";
  pop.style.display = "none";
  const btnResaltar = document.createElement("button");
  btnResaltar.type = "button";
  btnResaltar.textContent = "Resaltar";
  const btnLimpiar = document.createElement("button");
  btnLimpiar.type = "button";
  btnLimpiar.className = "juxy-hl-clear";
  btnLimpiar.textContent = "Limpiar todo";
  pop.append(btnResaltar, btnLimpiar);
  document.documentElement.appendChild(pop);

  function limpiar() {
    for (const m of document.querySelectorAll(".juxy-hl-mark")) {
      const padre = m.parentNode;
      while (m.firstChild) padre.insertBefore(m.firstChild, m);
      padre.removeChild(m);
    }
    document.normalize();
    pop.style.display = "none";
  }

  function resaltar() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    try {
      const rango = sel.getRangeAt(0);
      const nodo = document.createElement("mark");
      nodo.className = "juxy-hl-mark";
      rango.surroundContents(nodo);
      sel.removeAllRanges();
    } catch { /* selección a través de nodos: se ignora sin romper */ }
    pop.style.display = "none";
  }

  btnResaltar.addEventListener("click", (e) => { e.stopPropagation(); resaltar(); });
  btnLimpiar.addEventListener("click", (e) => { e.stopPropagation(); limpiar(); });

  function mostrarPop(rect) {
    pop.style.display = "inline-flex";
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 160, rect.left + (rect.width / 2) - 70))}px`;
    pop.style.top = `${Math.max(8, rect.top - 40)}px`;
  }

  document.addEventListener("mouseup", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !String(sel.toString() || "").trim()) { pop.style.display = "none"; return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    mostrarPop(rect);
  });
  document.addEventListener("mousedown", (e) => {
    if (!e.target.closest(".juxy-hl-pop")) pop.style.display = "none";
  });
})();
