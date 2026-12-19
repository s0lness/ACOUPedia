const heads = [...document.querySelectorAll<HTMLElement>("article[data-re] > h2, .ovw > h2, .related > h2, .mentions:not(.reflist) > h2")];
if (heads.length && matchMedia("(max-width: 40rem)").matches) {
  const open = (h: HTMLElement, on: boolean) => {
    const box = h.nextElementSibling as HTMLElement;
    h.setAttribute("aria-expanded", String(on));
    h.firstChild!.textContent = on ? "▾" : "▸";
    if (on) box.hidden = false;
    else box.setAttribute("hidden", "until-found");
  };
  for (const h of heads) {
    const box = document.createElement("div"), arrow = document.createElement("span");
    box.className = "sec";
    while (h.nextSibling && h.nextSibling.nodeName !== "H2") box.append(h.nextSibling);
    h.after(box);
    arrow.className = "arrow";
    h.prepend(arrow);
    h.classList.add("fold");
    h.tabIndex = 0;
    h.setAttribute("role", "button");
    open(h, false);
    box.addEventListener("beforematch", () => open(h, true));
    h.addEventListener("click", () => open(h, h.getAttribute("aria-expanded") !== "true"));
    h.addEventListener("keydown", (e) => { if (e.key === "Enter") h.click(); });
  }
  const first = document.getElementById("in-the-posts") ?? (document.querySelector("article[data-re], .ovw") ? null : heads[0]);
  if (first) open(first, true);
  const reveal = () => {
    const target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target) return;
    const h = target.matches("h2.fold") ? target : (target.closest(".sec")?.previousElementSibling as HTMLElement | null | undefined);
    if (h && h.getAttribute("aria-expanded") !== "true") {
      open(h, true);
      target.scrollIntoView();
    }
  };
  addEventListener("hashchange", reveal);
  reveal();
}
