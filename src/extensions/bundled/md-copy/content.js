(() => {
  "use strict";
  if (window.__juxyMdCopy) return;
  window.__juxyMdCopy = true;

  const pop = document.createElement("div");
  pop.className = "juxy-md-pop";
  pop.style.display = "none";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Copiar MD";
  btn.title = "Copiar selección como enlace Markdown";
  pop.appendChild(btn);
  document.documentElement.appendChild(pop);

  async function copiar() {
    const sel = window.getSelection();
    const texto = sel ? String(sel.toString() || "").trim() : "";
    if (!texto) return;
    const url = location.href;
    const md = `[${texto.replace(/\s+/g, " ").slice(0, 200)}](${url})`;
    try {
      await navigator.clipboard.writeText(md);
      btn.textContent = "Copiado ✓";
      setTimeout(() => { btn.textContent = "Copiar MD"; }, 1200);
    } catch {
      btn.textContent = "Sin acceso al portapapeles";
    }
    pop.style.display = "none";
  }

  btn.addEventListener("click", (e) => { e.stopPropagation(); void copiar(); });

  document.addEventListener("mouseup", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !String(sel.toString() || "").trim()) { pop.style.display = "none"; return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    pop.style.display = "inline-flex";
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 120, rect.left + (rect.width / 2) - 45))}px`;
    pop.style.top = `${Math.max(8, rect.top - 40)}px`;
  });
  document.addEventListener("mousedown", (e) => {
    if (!e.target.closest(".juxy-md-pop")) pop.style.display = "none";
  });
})();
