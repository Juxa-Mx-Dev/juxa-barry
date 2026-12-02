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
  $("new-tab").addEventListener("click", () => api.tabs.new("about:blank"));

  document.addEventListener("keydown", (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    if (event.key.toLowerCase() === "l") {
      event.preventDefault();
      $("url").focus();
      $("url").select();
    } else if (event.key.toLowerCase() === "t") {
      event.preventDefault();
      api.tabs.new("about:blank");
    } else if (event.key.toLowerCase() === "w") {
      event.preventDefault();
      if (activeId) api.tabs.close(activeId);
    }
  });
}

iniciar().catch((error) => {
  console.error("Barry shell no pudo iniciar", error);
});
