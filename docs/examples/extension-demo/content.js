(() => {
  if (document.getElementById("barry-demo-badge")) return;
  const badge = document.createElement("div");
  badge.id = "barry-demo-badge";
  badge.textContent = "Barry Demo · content script aislado";
  document.documentElement.appendChild(badge);
  globalThis.__barryDemoIsolated = "only-in-isolated-world";
  console.log("BARRY_DEMO_INJECTED");
})();
