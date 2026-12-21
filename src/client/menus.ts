export const filterBar = (root: HTMLElement, changed: () => void) => {
  const menus = [...root.querySelectorAll<HTMLElement>(".dd[data-dim]")], tags = root.querySelector<HTMLElement>(".tags")!;
  const params = new URLSearchParams(location.search);
  const picked: Record<string, Set<string>> = Object.fromEntries(menus.map((m) => [m.dataset.dim!, new Set((params.get(m.dataset.dim!) ?? "").split(",").filter(Boolean))]));
  for (const m of menus) for (const v of [...picked[m.dataset.dim!]]) if (!m.querySelector(`input[value="${v}"]`)) picked[m.dataset.dim!].delete(v);

  const open = (b: HTMLElement, on: boolean) => {
    b.setAttribute("aria-expanded", String(on));
    b.textContent = on ? "▾" : "▸";
    (b.parentElement!.nextElementSibling as HTMLElement).hidden = !on;
  };
  menus.forEach((m, i) => (m.dataset.c = String(i)));
  const chip = (text: string, remove: () => void, dim?: string) => {
    const b = document.createElement("button"), t = document.createElement("span");
    b.type = "button";
    b.className = dim ? "tag dimtag" : "tag";
    if (dim) b.dataset.c = root.querySelector<HTMLElement>(`.dd[data-dim="${dim}"]`)!.dataset.c;
    b.title = text;
    t.textContent = text;
    b.append(t, "×");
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
      const badge = m.querySelector(".picked"), one = picked[dim].size === 1 && m.querySelector(`input[value="${[...picked[dim]][0]}"]`)?.parentElement?.querySelector(".l")?.textContent;
      if (badge) {
        badge.textContent = picked[dim].size ? String(picked[dim].size) : "";
        m.querySelector(".one")!.textContent = one || "";
      }
      m.classList.toggle("on", picked[dim].size > 0);
      for (const subs of m.querySelectorAll<HTMLElement>(".subs")) if (subs.querySelector("input:checked")) open(subs.previousElementSibling!.querySelector<HTMLElement>(".exp")!, true);
    }
    const chips = [
      ...Object.entries(picked).flatMap(([dim, set]) => [...set].map((v) => chip(root.querySelector(`.dd[data-dim="${dim}"] input[value="${v}"]`)?.parentElement?.querySelector(".l")?.textContent ?? v, () => set.delete(v), dim))),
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
  return { picked, paint, write };
};

export const options = (root: HTMLElement, changed: () => void) => {
  const menus = [...root.querySelectorAll<HTMLDetailsElement>(".dd[data-opt]")], params = new URLSearchParams(location.search);
  const start = (m: HTMLElement) => m.dataset.start ?? "";
  const o = { v: {} as Record<string, string>, up: params.get("dir") === "up", paint: () => {}, write: (_: URLSearchParams) => {} };
  for (const m of menus) {
    const name = m.dataset.opt!, asked = params.get(name);
    o.v[name] = asked !== null && m.querySelector(`button[data-v="${asked}"]`) ? asked : start(m);
    m.addEventListener("click", (e) => {
      const b = (e.target as Element).closest<HTMLElement>("button[data-v]");
      if (!b) return;
      if (name === "sort") o.up = b.dataset.up === "1";
      o.v[name] = b.dataset.v!;
      m.open = !!m.closest(".sheet");
      changed();
    });
  }
  o.paint = () => {
    for (const m of menus) {
      const name = m.dataset.opt!;
      for (const b of m.querySelectorAll<HTMLElement>("button[data-v]")) {
        const on = b.dataset.v === o.v[name] && (name !== "sort" || (b.dataset.up === "1") === o.up);
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
        if (on) m.querySelector(".cur")!.textContent = b.textContent;
      }
    }
  };
  o.write = (p) => {
    for (const m of menus) if (o.v[m.dataset.opt!] !== start(m)) p.set(m.dataset.opt!, o.v[m.dataset.opt!]);
    if (o.up) p.set("dir", "up");
  };
  return o;
};

document.addEventListener("click", (e) => { for (const m of document.querySelectorAll<HTMLDetailsElement>("details.dd")) if (!m.contains(e.target as Node) && !m.closest(".sheet")) m.open = false; });
