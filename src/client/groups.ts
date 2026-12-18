const list = document.querySelector<HTMLElement>(".reflist, .artlist"), controls = document.querySelector<HTMLElement>(".gctl");
if (list && controls) {
  const shut = new Set<string>();
  const heads = () => [...list.querySelectorAll<HTMLElement>(":scope > h2")];
  const apply = () => {
    let closed = false, count: HTMLElement | null = null, n = 0;
    for (const el of [...list.children] as HTMLElement[]) {
      if (el.tagName === "H2") {
        if (count) count.textContent = String(n);
        if (!el.dataset.key) {
          const arrow = document.createElement("span"), size = document.createElement("span");
          el.dataset.key = el.id || el.textContent!;
          arrow.className = "arrow";
          size.className = "gn";
          el.prepend(arrow);
          el.append(size);
          el.tabIndex = 0;
          el.setAttribute("role", "button");
        }
        closed = shut.has(el.dataset.key);
        n = 0;
        el.querySelector(".arrow")!.textContent = closed ? "▸" : "▾";
        el.setAttribute("aria-expanded", String(!closed));
        count = el.querySelector<HTMLElement>(".gn");
      } else if (el.matches(".post, ul")) {
        el.hidden = closed;
        n += el.tagName === "UL" ? el.children.length : 1;
      }
    }
    if (count) count.textContent = String(n);
    controls.hidden = !heads().length;
  };
  const toggle = (h: HTMLElement) => { if (!shut.delete(h.dataset.key!)) shut.add(h.dataset.key!); apply(); };
  list.addEventListener("click", (e) => {
    const h = (e.target as Element).closest<HTMLElement>("h2");
    if (h?.parentElement === list && !(e.target as Element).closest("a")) toggle(h);
  });
  list.addEventListener("keydown", (e) => {
    const h = e.target as HTMLElement;
    if (e.key === "Enter" && h.tagName === "H2" && h.parentElement === list) toggle(h);
  });
  controls.addEventListener("click", (e) => {
    const all = (e.target as Element).closest<HTMLElement>("button")?.dataset.all;
    if (!all) return;
    shut.clear();
    if (all === "shut") for (const h of heads()) shut.add(h.dataset.key!);
    apply();
  });
  new MutationObserver(apply).observe(list, { childList: true });
  apply();
}
