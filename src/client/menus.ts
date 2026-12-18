import { load } from "./search";

export const filterBar = (root: HTMLElement, changed: () => void) => {
  const menus = [...root.querySelectorAll<HTMLDetailsElement>(".dd")], tags = root.querySelector<HTMLElement>(".tags")!;
  const params = new URLSearchParams(location.search);
  const picked: Record<string, Set<string>> = Object.fromEntries(menus.map((m) => [m.dataset.dim!, new Set((params.get(m.dataset.dim!) ?? "").split(",").filter(Boolean))]));
  for (const m of menus) for (const v of [...picked[m.dataset.dim!]]) if (!m.querySelector(`input[value="${v}"]`)) picked[m.dataset.dim!].delete(v);

  const open = (b: HTMLElement, on: boolean) => {
    b.setAttribute("aria-expanded", String(on));
    b.textContent = on ? "▾" : "▸";
    (b.parentElement!.nextElementSibling as HTMLElement).hidden = !on;
  };
  const chip = (text: string, remove: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tag";
    b.textContent = `${text} ×`;
    b.addEventListener("click", () => { remove(); changed(); });
    return b;
  };
  const paint = (counts: Record<string, Map<string, number>>, extra: [string, () => void][] = []) => {
    for (const m of menus) {
      const dim = m.dataset.dim!;
      for (const box of m.querySelectorAll<HTMLInputElement>("input")) {
        box.checked = picked[dim].has(box.value);
        box.parentElement!.querySelector(".n")!.textContent = (counts[dim]?.get(box.value) ?? 0).toLocaleString("en");
      }
      m.querySelector(".picked")!.textContent = picked[dim].size ? String(picked[dim].size) : "";
      m.classList.toggle("on", picked[dim].size > 0);
      for (const subs of m.querySelectorAll<HTMLElement>(".subs")) if (subs.querySelector("input:checked")) open(subs.previousElementSibling!.querySelector<HTMLElement>(".exp")!, true);
    }
    const chips = [
      ...Object.entries(picked).flatMap(([dim, set]) => [...set].map((v) => chip(root.querySelector(`.dd[data-dim="${dim}"] input[value="${v}"]`)?.parentElement?.querySelector(".l")?.textContent ?? v, () => set.delete(v)))),
      ...extra.map(([text, remove]) => chip(text, remove)),
    ];
    if (chips.length) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "fclear";
      c.textContent = "Clear all";
      c.addEventListener("click", () => { for (const set of Object.values(picked)) set.clear(); for (const [, remove] of extra) remove(); changed(); });
      chips.push(c);
    }
    tags.replaceChildren(...chips);
    tags.hidden = !chips.length;
  };
  const write = (p: URLSearchParams) => { for (const [dim, set] of Object.entries(picked)) if (set.size) p.set(dim, [...set].join(",")); };

  for (const m of menus) m.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement, set = picked[m.dataset.dim!], parent = box.value.split(":")[0];
    if (box.checked) for (const v of [...set]) if (v !== box.value && (v === parent || v.startsWith(`${box.value}:`))) set.delete(v);
    set[box.checked ? "add" : "delete"](box.value);
    changed();
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>(".exp");
    if (!b) return;
    e.preventDefault();
    open(b, b.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("click", (e) => { for (const m of menus) if (!m.contains(e.target as Node)) m.open = false; });
  return { picked, paint, write };
};

(window as any).wiki = { filterBar, load };
