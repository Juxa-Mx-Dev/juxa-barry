(() => {
  if (document.getElementById("barry-demo-badge")) return;
  const badge = document.createElement("div");
  badge.id = "barry-demo-badge";
  badge.textContent = "Barry Demo · content script aislado";
  document.documentElement.appendChild(badge);
  console.log("BARRY_DEMO_INJECTED");
})();
