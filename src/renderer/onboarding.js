const api = window.juxyOnboard;
const $ = (id) => document.getElementById(id);

const MOTORES = [
  { id: "barry", name: "Juxy", sub: "Privado, sin rastreo" },
  { id: "google", name: "Google", sub: "Resultados amplios" },
  { id: "bing", name: "Bing", sub: "Microsoft" },
  { id: "duckduckgo", name: "DuckDuckGo", sub: "Privacidad" },
  { id: "brave", name: "Brave", sub: "Independiente" },
  { id: "ecosia", name: "Ecosia", sub: "Planta árboles" },
  { id: "startpage", name: "Startpage", sub: "Google anónimo" },
  { id: "qwant", name: "Qwant", sub: "Europeo" },
  { id: "yahoo", name: "Yahoo", sub: "Clásico" },
];

let paso = 1;
let elegido = "barry";
let ocupado = false;

function activar(p) {
  paso = p;
  for (const el of document.querySelectorAll(".step")) {
    el.classList.toggle("active", el.dataset.step === String(p));
  }
}

function pintarMotores() {
  const contenedor = $("engines");
  contenedor.textContent = "";
  for (const motor of MOTORES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "engine";
    btn.setAttribute("aria-pressed", String(motor.id === elegido));
    btn.addEventListener("click", () => {
      elegido = motor.id;
      for (const b of contenedor.children) b.setAttribute("aria-pressed", String(b.dataset.id === elegido));
      void api.setEngine(elegido);
    });
    btn.dataset.id = motor.id;
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.textContent = motor.name.charAt(0).toUpperCase();
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = motor.name;
    const sub = document.createElement("span");
    sub.className = "sub";
    sub.textContent = motor.sub;
    btn.append(dot, name, sub);
    contenedor.appendChild(btn);
  }
}

async function iniciar() {
  try {
    const estado = await api.state();
    if (estado?.engine && MOTORES.some((m) => m.id === estado.engine)) elegido = estado.engine;
  } catch { /* valores por defecto */ }
  pintarMotores();
  if (elegido !== "barry") {
    for (const b of document.querySelectorAll(".engine")) {
      b.setAttribute("aria-pressed", String(b.dataset.id === elegido));
    }
  }
}

async function terminar() {
  if (ocupado) return;
  ocupado = true;
  try { await api.complete(); } catch { /* cierra de todas formas */ }
  ocupado = false;
}

$("start").addEventListener("click", () => activar(2));
$("next").addEventListener("click", () => activar(3));
$("back").addEventListener("click", () => activar(1));
$("done").addEventListener("click", () => void terminar());
$("skip").addEventListener("click", () => void terminar());

document.querySelectorAll("[data-open]").forEach((a) => {
  a.addEventListener("click", (e) => e.preventDefault());
});

void iniciar();
