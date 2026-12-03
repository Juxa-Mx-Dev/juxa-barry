/**
 * Shell de Barry by JUXA — renderer del chrome.
 * No tiene Node: solo habla con `window.barry` (preload seguro).
 */
const api = window.barry;
const $ = (id) => document.getElementById(id);

let tabs = [];
let activeId = null;

function activa() {
  return tabs.find((t) => t.id === activeId) || null;
}

function pintarTabs() {
  const contenedor = $("tabs");
  contenedor.textContent = "";
  for (const tab of tabs) {
    const wrapper = document.createElement("div");
    wrapper.className = "barry-tab";
    wrapper.dataset.active = String(tab.id === activeId);

    const label = document.createElement("button");
    label.type = "button";
    label.className = "tab-label";
    label.setAttribute("role", "tab");
    label.setAttribute("aria-selected", String(tab.id === activeId));
    label.textContent = tab.title || tab.url || "Nueva pestaña";
    label.title = tab.title || tab.url || "";
    label.addEventListener("click", () => api.tabs.activate(tab.id));
    wrapper.appendChild(label);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.setAttribute("aria-label", `Cerrar pestaña: ${tab.title || tab.url}`);
    close.textContent = "×";
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      api.tabs.close(tab.id);
    });
    wrapper.appendChild(close);

    contenedor.appendChild(wrapper);
  }
}

function sincronizarUrl() {
  const tab = activa();
  $("url").value = tab && tab.url !== "about:blank" ? tab.url : "";
}

function aplicarEstado(data) {
  tabs = data.tabs || [];
  activeId = data.activeId || null;
  pintarTabs();
  sincronizarUrl();
}

function estadoDescarga(status) {
  const mapa = {
    downloading: "Descargando",
    paused: "Pausada",
    completed: "Completada",
    failed: "Fallida",
    cancelled: "Cancelada",
  };
  return mapa[status] || status;
}

function pintarDrawer(kind, data) {
  const lista = $("drawer-list");
  lista.textContent = "";
  $("drawer-title").textContent =
    kind === "downloads" ? "Descargas" : kind === "settings" ? "Ajustes" : "Historial";

  if (kind === "settings") {
    const motores = [
      ["barry", "Barry Search"],
      ["google", "Google"],
      ["bing", "Bing"],
      ["brave", "Brave Search"],
      ["duckduckgo", "DuckDuckGo"],
    ];
    const etiqueta = document.createElement("label");
    etiqueta.className = "barry-setting-label";
    etiqueta.textContent = "Motor de búsqueda";
    const select = document.createElement("select");
    select.className = "barry-setting-select";
    select.id = "settings-engine";
    for (const [id, nombre] of motores) {
      const opcion = document.createElement("option");
      opcion.value = id;
      opcion.textContent = nombre;
      if (data.settings?.engine === id) opcion.selected = true;
      select.appendChild(opcion);
    }
    const guardar = document.createElement("button");
    guardar.type = "button";
    guardar.className = "barry-setting-save";
    guardar.textContent = "Guardar";
    const estado = document.createElement("span");
    estado.className = "barry-setting-status";
    guardar.addEventListener("click", async () => {
      const ok = await api.settings.setSearch(select.value);
      estado.textContent = ok ? "Motor actualizado." : "No se pudo actualizar.";
    });
    etiqueta.appendChild(select);
    lista.append(etiqueta, guardar, estado);

    const atajos = document.createElement("div");
    atajos.className = "barry-setting-block";
    const tituloAtajos = document.createElement("strong");
    tituloAtajos.textContent = "Atajos";
    atajos.appendChild(tituloAtajos);
    for (const [tecla, accion] of [
      ["⌘L", "Abrir ubicación"],
      ["⌘T", "Nueva pestaña"],
      ["⌘W", "Cerrar pestaña"],
      ["⌘R", "Recargar"],
      ["⌘[ / ⌘]", "Atrás / adelante"],
      ["⌘,", "Ajustes"],
    ]) {
      const fila = document.createElement("div");
      fila.className = "barry-setting-row";
      fila.innerHTML = `<span>${accion}</span><kbd>${tecla}</kbd>`;
      atajos.appendChild(fila);
    }
    lista.appendChild(atajos);

    const acerca = document.createElement("div");
    acerca.className = "barry-setting-block";
    const tituloAcerca = document.createElement("strong");
    tituloAcerca.textContent = "Acerca de";
    acerca.appendChild(tituloAcerca);
    const info = document.createElement("p");
    info.className = "barry-setting-note";
    info.textContent = "Barry by JUXA · staging · Barry Search en acceso anticipado.";
    acerca.appendChild(info);
    lista.appendChild(acerca);
    return;
  }

  if (kind === "downloads") {
    const items = data.downloads || [];
    if (items.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "barry-drawer-empty";
      vacio.textContent = "No hay descargas.";
      lista.appendChild(vacio);
      return;
    }
    for (const item of items) {
      const fila = document.createElement("div");
      fila.className = "barry-drawer-row";
      const nombre = document.createElement("strong");
      nombre.textContent = item.fileName;
      const detalle = document.createElement("span");
      detalle.textContent = `${estadoDescarga(item.status)}${item.error ? ` · ${item.error}` : ""}`;
      fila.append(nombre, detalle);
      lista.appendChild(fila);
    }
    return;
  }

  const items = data.history || [];
  if (items.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "barry-drawer-empty";
    vacio.textContent = "No hay historial.";
    lista.appendChild(vacio);
    return;
  }
  for (const item of items) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "barry-drawer-row";
    const titulo = document.createElement("strong");
    titulo.textContent = item.title || item.url;
    const url = document.createElement("span");
    url.textContent = item.url;
    boton.append(titulo, url);
    boton.addEventListener("click", async () => {
      await api.navigate(item.url);
      await cerrarDrawer();
    });
    lista.appendChild(boton);
  }
}

async function abrirDrawer(kind) {
  const data = await api.panel.open(kind);
  $("drawer").hidden = false;
  pintarDrawer(data.kind, data);
}

async function cerrarDrawer() {
  await api.panel.close();
  $("drawer").hidden = true;
}

async function iniciar() {
  aplicarEstado(await api.tabs.list());
  api.tabs.onUpdate(aplicarEstado);

  $("omnibox").addEventListener("submit", async (event) => {
    event.preventDefault();
    await api.navigate($("url").value);
  });

  $("back").addEventListener("click", () => api.back());
  $("forward").addEventListener("click", () => api.forward());
  $("reload").addEventListener("click", () => api.reload());
  $("new-tab").addEventListener("click", () => api.tabs.new());
  $("history").addEventListener("click", () => void abrirDrawer("history"));
  $("downloads").addEventListener("click", () => void abrirDrawer("downloads"));
  $("settings").addEventListener("click", () => void abrirDrawer("settings"));
  api.panel.onOpenRequest((kind) => {
    void abrirDrawer(kind);
  });
  $("drawer-close").addEventListener("click", () => void cerrarDrawer());
  api.panel.onUpdate((data) => {
    if (!$("drawer").hidden && data.kind) pintarDrawer(data.kind, data);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("drawer").hidden) {
      void cerrarDrawer();
      return;
    }
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    if (event.key.toLowerCase() === "l") {
      event.preventDefault();
      $("url").focus();
      $("url").select();
    } else if (event.key.toLowerCase() === "t") {
      event.preventDefault();
      api.tabs.new();
    } else if (event.key.toLowerCase() === "w") {
      event.preventDefault();
      if (activeId) api.tabs.close(activeId);
    }
  });
}

iniciar().catch((error) => {
  console.error("Barry shell no pudo iniciar", error);
});
