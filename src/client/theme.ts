document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest(".theme, .themerow")) return;
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("acoup-wiki:theme", next); } catch {}
});
