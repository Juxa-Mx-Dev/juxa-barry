(() => {
  "use strict";
  if (window.__juxyReadingRuler) return;
  window.__juxyReadingRuler = true;

  let activa = false;
  const linea = document.createElement("div");
  linea.className = "juxy-ruler-line";
  linea.style.display = "none";
  document.documentElement.appendChild(linea);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "juxy-ruler-btn";
  btn.dataset.on = "false";
  btn.textContent = "Regla · Alt+R";
  btn.title = "Alternar regla de lectura (Alt+R)";
  document.documentElement.appendChild(btn);

  function actualizar(y) {
    if (!activa) return;
    linea.style.display = "block";
    linea.style.top = `${Math.round(y)}px`;
  }
  function activar() {
    activa = !activa;
    btn.dataset.on = String(activa);
    btn.textContent = activa ? "Regla activa" : "Regla · Alt+R";
    if (!activa) linea.style.display = "none";
  }
  btn.addEventListener("click", (e) => { e.stopPropagation(); activar(); });
  document.addEventListener("mousemove", (e) => actualizar(e.clientY), { passive: true });
  document.addEventListener("scroll", () => { if (activa) linea.style.display = "none"; }, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.key === "r" && e.altKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); activar(); }
  });
})();
