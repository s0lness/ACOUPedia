const list = document.querySelector<HTMLElement>("ul.sortable");
const buttons = [...document.querySelectorAll<HTMLButtonElement>(".lsort button")];
if (list && buttons.length) {
  const items = [...list.children] as HTMLElement[];
  let sort = "n", up = false;
  for (const b of buttons) b.addEventListener("click", () => {
    if (b.dataset.sort === sort) up = !up;
    else { sort = b.dataset.sort!; up = false; }
    const flip = up ? -1 : 1, alpha = (x: HTMLElement, y: HTMLElement) => +x.dataset.a! - +y.dataset.a!;
    list.append(...items.sort(sort === "a" ? (x, y) => flip * alpha(x, y) : (x, y) => flip * (+y.dataset.n! - +x.dataset.n!) || alpha(x, y)));
    for (const o of buttons) {
      const on = o.dataset.sort === sort;
      o.classList.toggle("active", on);
      o.setAttribute("aria-pressed", String(on));
      o.querySelector(".dir")!.textContent = on ? (up ? " ↑" : " ↓") : "";
    }
  });
}
