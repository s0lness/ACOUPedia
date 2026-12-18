document.addEventListener("click", (e) => {
  const target = e.target as Element, toggle = target.closest<HTMLElement>(".voir");
  if (!toggle || target.closest("a")) return;
  const open = toggle.getAttribute("aria-expanded") !== "true";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.querySelector(".arrow")!.textContent = open ? "▾" : "▸";
  toggle.parentElement!.querySelector("ul")!.hidden = !open;
});
document.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  if (e.key === "Enter" && target.classList?.contains("voir")) target.click();
});
