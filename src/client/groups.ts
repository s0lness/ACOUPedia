const list = document.querySelector<HTMLElement>(".reflist"), controls = document.querySelector<HTMLElement>(".gctl");
if (list && controls) {
  const shut = new Set<string>();
  const heads = () => [...list.querySelectorAll<HTMLElement>(":scope > h2[id]")];
  const apply = () => {
    let closed = false, count: HTMLElement | null = null, n = 0;
    for (const el of [...list.children] as HTMLElement[]) {
      if (el.tagName === "H2" && el.id) {
        if (count) count.textContent = String(n);
        closed = shut.has(el.id);
        n = 0;
        if (!el.querySelector(".arrow")) {
          const arrow = document.createElement("span"), size = document.createElement("span");
          arrow.className = "arrow";
          size.className = "gn";
          el.prepend(arrow);
          el.append(size);
          el.tabIndex = 0;
          el.setAttribute("role", "button");
        }
        el.querySelector(".arrow")!.textContent = closed ? "▸" : "▾";
        el.setAttribute("aria-expanded", String(!closed));
        count = el.querySelector<HTMLElement>(".gn");
      } else if (el.classList.contains("post")) {
        el.hidden = closed;
        n++;
      }
    }
    if (count) count.textContent = String(n);
  };
  const toggle = (h: HTMLElement) => { if (!shut.delete(h.id)) shut.add(h.id); apply(); };
  list.addEventListener("click", (e) => {
    const h = (e.target as Element).closest<HTMLElement>(".reflist > h2[id]");
    if (h && !(e.target as Element).closest("a")) toggle(h);
  });
  list.addEventListener("keydown", (e) => {
    const h = e.target as HTMLElement;
    if (e.key === "Enter" && h.matches(".reflist > h2[id]")) toggle(h);
  });
  controls.addEventListener("click", (e) => {
    const all = (e.target as Element).closest<HTMLElement>("button")?.dataset.all;
    if (!all) return;
    shut.clear();
    if (all === "shut") for (const h of heads()) shut.add(h.id);
    apply();
  });
  new MutationObserver(apply).observe(list, { childList: true });
  apply();
}
