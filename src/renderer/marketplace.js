const api = window.juxyMarket;
const $ = (id) => document.getElementById(id);
const statusEl = $("mp-status");
let data = null;
let ocupado = false;

function aviso(texto, tipo = "") {
  if (!statusEl) return;
  statusEl.textContent = texto || "";
  statusEl.dataset.tipo = tipo;
}

function tarjetaInstalada(ext) {
  const card = document.createElement("article");
  card.className = "mp-card";
  const head = document.createElement("div");
  head.className = "mp-card-head";
  const title = document.createElement("div");
  const h3 = document.createElement("h3");
  h3.textContent = ext.name || ext.key || "Extensión";
  const small = document.createElement("small");
  small.textContent = `v${ext.version || "?"} · ${ext.source || "local"}${ext.error ? ` · ${ext.error}` : ""}`;
  title.append(h3, small);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "mp-toggle";
  toggle.setAttribute("aria-pressed", String(Boolean(ext.enabled)));
  toggle.textContent = ext.enabled ? "Activa" : "Desactivada";
  toggle.addEventListener("click", async () => {
    if (ocupado) return;
    ocupado = true;
    toggle.disabled = true;
    const res = await api.setEnabled(ext.key, !ext.enabled);
    ocupado = false;
    if (res?.ok) await cargar(ext.enabled ? "Extensión desactivada." : "Extensión activada.");
    else aviso(res?.error || "No se pudo cambiar el estado.", "error");
  });
  head.append(title, toggle);
  const desc = document.createElement("p");
  desc.textContent = ext.description || "Sin descripción.";
  const perms = document.createElement("div");
  perms.className = "mp-perms";
  for (const p of ext.permissionDetails || []) {
    const chip = document.createElement("span");
    chip.className = "mp-perm";
    chip.textContent = p;
    perms.appendChild(chip);
  }
  const actions = document.createElement("div");
  actions.className = "mp-card-actions";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "mp-btn mp-danger";
  remove.textContent = "Eliminar";
  remove.addEventListener("click", async () => {
    if (ocupado) return;
    ocupado = true;
    const res = await api.remove(ext.key);
    ocupado = false;
    if (res?.ok) await cargar("Extensión eliminada.");
    else if (res?.error !== "cancelado") aviso(res?.detail || res?.error || "No se pudo eliminar.", "error");
  });
  actions.append(remove);
  card.append(head, desc, perms, actions);
  return card;
}

function tarjetaRemota(ext) {
  const card = document.createElement("article");
  card.className = "mp-card";
  const head = document.createElement("div");
  head.className = "mp-card-head";
  const title = document.createElement("div");
  const h3 = document.createElement("h3");
  h3.textContent = ext.nombre || "Extensión JUXA";
  const small = document.createElement("small");
  small.textContent = [ext.version ? `v${ext.version}` : null, ext.autor || null].filter(Boolean).join(" · ") || "Catálogo JUXA";
  title.append(h3, small);
  head.append(title);
  const desc = document.createElement("p");
  desc.textContent = ext.descripcion || "Sin descripción.";
  const actions = document.createElement("div");
  actions.className = "mp-card-actions";
  if (data?.catalogInstall) {
    const instalar = document.createElement("button");
    instalar.type = "button";
    instalar.className = "mp-btn";
    instalar.textContent = "Instalar";
    instalar.addEventListener("click", async () => {
      if (ocupado) return;
      ocupado = true;
      instalar.disabled = true;
      const res = await api.installCatalog(ext.id);
      ocupado = false;
      if (res?.ok) await cargar(`«${ext.nombre}» instalada.`);
      else if (res?.error !== "cancelado") aviso(res?.detail || res?.error || "No se pudo instalar.", "error");
    });
    actions.append(instalar);
  } else {
    const nota = document.createElement("span");
    nota.className = "mp-note";
    nota.textContent = "Instalación desde catálogo no disponible todavía";
    actions.append(nota);
  }
  const ver = document.createElement("a");
  ver.className = "mp-btn ghost";
  ver.textContent = "Ver en el servicio";
  if (ext.url) {
    ver.href = ext.url;
    ver.target = "_blank";
    ver.rel = "noreferrer";
  } else {
    ver.href = "#";
    ver.addEventListener("click", (e) => e.preventDefault());
  }
  actions.append(ver);
  card.append(head, desc, actions);
  return card;
}

function tarjetaBundled(ext) {
  const card = document.createElement("article");
  card.className = "mp-card";
  const head = document.createElement("div");
  head.className = "mp-card-head";
  const title = document.createElement("div");
  const h3 = document.createElement("h3");
  h3.textContent = ext.name || "Extensión JUXA";
  const small = document.createElement("small");
  small.textContent = `v${ext.version || "1.0.0"} · ${ext.installed ? "Instalada" : "Incluida en Juxy"}`;
  title.append(h3, small);
  head.append(title);
  const desc = document.createElement("p");
  desc.textContent = ext.description || "Sin descripción.";
  const actions = document.createElement("div");
  actions.className = "mp-card-actions";
  if (ext.installed) {
    const badge = document.createElement("span");
    badge.className = "mp-badge";
    badge.textContent = ext.enabled ? "Activa" : "Instalada · desactivada";
    actions.append(badge);
  } else {
    const instalar = document.createElement("button");
    instalar.type = "button";
    instalar.className = "mp-btn";
    instalar.textContent = "Instalar";
    instalar.addEventListener("click", async () => {
      if (ocupado) return;
      ocupado = true;
      instalar.disabled = true;
      const res = await api.installBundled(ext.slug);
      ocupado = false;
      if (res?.ok) await cargar(`«${ext.name}» instalada.`);
      else aviso(res?.detail || res?.error || "No se pudo instalar.", "error");
    });
    actions.append(instalar);
  }
  card.append(head, desc, actions);
  return card;
}

function pintar() {
  const instaladas = $("mp-installed");
  const remotas = $("mp-remote");
  const bundled = $("mp-bundled");
  instaladas.textContent = "";
  remotas.textContent = "";
  bundled.textContent = "";
  const ext = Array.isArray(data?.extensions) ? data.extensions : [];
  $("mp-count").textContent = `${ext.filter((e) => e.enabled).length} activas · ${ext.length} instaladas`;
  if (!data?.ready) {
    instaladas.innerHTML = '<div class="mp-empty"><strong>Runtime de extensiones no disponible</strong>Este arranque no cargó el gestor local. Reinicia Juxy e inténtalo de nuevo.</div>';
  } else if (!ext.length) {
    instaladas.innerHTML = '<div class="mp-empty"><strong>No hay extensiones instaladas</strong>Instala una extensión desde carpeta (modo desarrollador) o desde un ZIP firmado por su autor.</div>';
  } else {
    for (const e of ext) instaladas.appendChild(tarjetaInstalada(e));
  }
  if (!data?.remoteOk) {
    remotas.innerHTML = '<div class="mp-empty"><strong>Catálogo no disponible</strong>No se pudo consultar el servicio de extensiones. La instalación local sigue disponible.</div>';
  } else if (!(data?.remote || []).length) {
    remotas.innerHTML = '<div class="mp-empty"><strong>El catálogo aún está vacío</strong>El servicio JUXA no publica paquetes instalables todavía. Puedes instalar una extensión local desde carpeta o ZIP.</div>';
  } else {
    for (const e of data.remote) remotas.appendChild(tarjetaRemota(e));
  }
  $("mp-remote-state").textContent = data?.remoteOk ? `${data.remote?.length || 0} disponibles` : "Sin conexión";

  const list = Array.isArray(data?.bundled) ? data.bundled : [];
  $("mp-bundled-state").textContent = `${list.length} incluidas`;
  if (!data?.ready) {
    bundled.innerHTML = '<div class="mp-empty"><strong>Runtime de extensiones no disponible</strong>Reinicia Juxy para instalar las extensiones incluidas.</div>';
  } else if (!list.length) {
    bundled.innerHTML = '<div class="mp-empty"><strong>Sin extensiones incluidas</strong>La app no empaquetó extensiones propias en este arranque.</div>';
  } else {
    for (const e of list) bundled.appendChild(tarjetaBundled(e));
  }
}

async function cargar(mensaje = "") {
  aviso("Cargando extensiones…");
  try {
    data = await api.data();
  } catch {
    data = { ok: false, ready: false, extensions: [], remote: [], remoteOk: false };
  }
  pintar();
  aviso(mensaje || (data?.ok === false ? "No se pudo cargar el estado de extensiones." : ""));
}

async function instalar(tipo) {
  if (ocupado) return;
  ocupado = true;
  aviso(tipo === "folder" ? "Selecciona la carpeta de la extensión…" : "Selecciona el ZIP de la extensión…");
  const res = tipo === "folder" ? await api.installFolder() : await api.installZip();
  ocupado = false;
  if (res?.ok) return cargar("Extensión instalada. Ya aparece en la lista.");
  if (res?.error === "cancelado") return aviso("");
  aviso(res?.detail || res?.error || "No se pudo instalar la extensión.", "error");
}

$("mp-zip").addEventListener("click", () => void instalar("zip"));
$("mp-folder").addEventListener("click", () => void instalar("folder"));
$("mp-open-folder").addEventListener("click", async () => {
  const res = await api.openFolder();
  if (!res?.ok) aviso(res?.detail || "No se pudo abrir la carpeta.", "error");
});
$("mp-settings").addEventListener("click", () => void api.openSettings());
$("mp-close").addEventListener("click", () => void api.close());

void cargar();
