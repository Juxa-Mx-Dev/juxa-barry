(() => {
  "use strict";
  if (window.__juxyPageNotes) return;
  window.__juxyPageNotes = true;

  const clave = `juxy-notes:${location.origin}${location.pathname}`;

  let texto = "";
  try { texto = localStorage.getItem(clave) || ""; } catch { /* almacenamiento no disponible */ }

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "juxy-notes-btn";
  btn.textContent = "Notas";
  btn.title = "Abrir notas de esta página";
  document.documentElement.appendChild(btn);

  const panel = document.createElement("aside");
  panel.className = "juxy-notes-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Notas de página");
  const head = document.createElement("div");
  head.className = "juxy-notes-head";
  const titulo = document.createElement("strong");
  titulo.textContent = "Notas de esta página";
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "juxy-notes-close";
  cerrar.textContent = "×";
  cerrar.setAttribute("aria-label", "Cerrar notas");
  head.append(titulo, cerrar);
  const area = document.createElement("textarea");
  area.placeholder = "Escribe aquí lo que necesites recordar de esta página…";
  area.value = texto;
  const hint = document.createElement("div");
  hint.className = "juxy-notes-hint";
  hint.textContent = "Se guarda automáticamente en este equipo, solo para este sitio.";
  panel.append(head, area, hint);
  document.documentElement.appendChild(panel);

  function guardar() {
    try { localStorage.setItem(clave, area.value); } catch { /* sin espacio o bloqueado */ }
  }
  function abrir() {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) area.focus();
  }
  btn.addEventListener("click", (e) => { e.stopPropagation(); abrir(); });
  cerrar.addEventListener("click", () => { panel.hidden = true; });
  area.addEventListener("input", guardar);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { panel.hidden = true; }
  });
})();
