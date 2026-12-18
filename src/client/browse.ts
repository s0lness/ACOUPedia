import { load, norm, rank, rowLink, type Row } from "./search";

const root = document.querySelector<HTMLElement>(".browse");
if (root) {
  const q = root.querySelector<HTMLInputElement>(".psearch")!, list = root.querySelector<HTMLElement>(".blist")!, count = root.querySelector<HTMLElement>(".count")!;
  const tags = root.querySelector<HTMLElement>(".tags")!, more = root.querySelector<HTMLButtonElement>(".more")!;
  const sorts = [...root.querySelectorAll<HTMLButtonElement>(".bsort button")], menus = [...root.querySelectorAll<HTMLDetailsElement>(".dd")];
  const keys: Record<string, (r: Row) => string[]> = { kind: (r) => (r[9] ? [r[2], `${r[2]}:${r[9]}`] : [r[2]]), world: (r) => (r[10] ? [r[5], `${r[5]}:${r[10]}`] : [r[5]]), domain: (r) => r[6].split(" ") };
  const params = new URLSearchParams(location.search);
  const picked: Record<string, Set<string>> = Object.fromEntries(menus.map((m) => [m.dataset.dim!, new Set((params.get(m.dataset.dim!) ?? "").split(",").filter(Boolean))]));
  for (const m of menus) for (const v of [...picked[m.dataset.dim!]]) if (!m.querySelector(`input[value="${v}"]`)) picked[m.dataset.dim!].delete(v);
  let sort = params.get("sort") === "a" ? "a" : "n", up = params.get("dir") === "up", shown = 100;
  q.value = params.get("q") ?? "";

  const open = (b: HTMLElement, on: boolean) => {
    b.setAttribute("aria-expanded", String(on));
    b.textContent = on ? "▾" : "▸";
    (b.parentElement!.nextElementSibling as HTMLElement).hidden = !on;
  };
  const save = () => {
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value);
    for (const [dim, set] of Object.entries(picked)) if (set.size) p.set(dim, [...set].join(","));
    if (sort !== "n") p.set("sort", sort);
    if (up) p.set("dir", "up");
    history.replaceState(null, "", p.size ? `?${p}` : location.pathname);
  };

  const render = async () => {
    const all = (await load()).filter((x) => x.row[2] !== "post" && x.row[2] !== "series");
    const text = norm(q.value).trim(), ws = text.split(/\s+/).filter(Boolean);
    const found = ws.length ? rank(all, text, ws).map(([x]) => x) : all;
    const pass = (r: Row, skip?: string) => Object.entries(picked).every(([dim, set]) => dim === skip || !set.size || keys[dim](r).some((k) => set.has(k)));
    for (const m of menus) {
      const dim = m.dataset.dim!, n = new Map<string, number>();
      for (const x of found) if (pass(x.row, dim)) for (const k of keys[dim](x.row)) n.set(k, (n.get(k) ?? 0) + 1);
      for (const box of m.querySelectorAll<HTMLInputElement>("input")) {
        box.checked = picked[dim].has(box.value);
        box.parentElement!.querySelector(".n")!.textContent = (n.get(box.value) ?? 0).toLocaleString("en");
      }
      m.querySelector(".picked")!.textContent = picked[dim].size ? String(picked[dim].size) : "";
      m.classList.toggle("on", picked[dim].size > 0);
      for (const subs of m.querySelectorAll<HTMLElement>(".subs")) if (subs.querySelector("input:checked")) open(subs.previousElementSibling!.querySelector<HTMLElement>(".exp")!, true);
    }
    const keep = found.filter((x) => pass(x.row));
    const flip = up ? -1 : 1;
    keep.sort(sort === "a" ? (a, b) => flip * a.title.localeCompare(b.title) : (a, b) => flip * (b.row[4] - a.row[4]) || a.title.localeCompare(b.title));
    count.textContent = `${keep.length.toLocaleString("en")} ${keep.length === 1 ? "entry" : "entries"}`;
    list.replaceChildren(...keep.slice(0, shown).map((x) => { const li = document.createElement("li"); li.append(rowLink(x.row, "")); return li; }));
    more.hidden = keep.length <= shown;
    for (const b of sorts) {
      const on = b.dataset.sort === sort;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector(".dir")!.textContent = on ? (up ? " ↑" : " ↓") : "";
    }
    const chips = Object.entries(picked).flatMap(([dim, set]) => [...set].map((v) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tag";
      b.textContent = `${root.querySelector(`.dd[data-dim="${dim}"] input[value="${v}"]`)?.parentElement?.querySelector(".l")?.textContent ?? v} ×`;
      b.addEventListener("click", () => { set.delete(v); shown = 100; save(); render(); });
      return b;
    }));
    if (chips.length) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "fclear";
      c.textContent = "Clear all";
      c.addEventListener("click", () => { for (const set of Object.values(picked)) set.clear(); shown = 100; save(); render(); });
      chips.push(c);
    }
    tags.replaceChildren(...chips);
    tags.hidden = !chips.length;
    (window as any).paintRead?.(list);
  };

  q.addEventListener("input", () => { shown = 100; save(); render(); });
  more.addEventListener("click", () => { shown += 200; render(); });
  for (const b of sorts) b.addEventListener("click", () => { if (b.dataset.sort === sort) up = !up; else { sort = b.dataset.sort!; up = false; } shown = 100; save(); render(); });
  for (const m of menus) m.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement, set = picked[m.dataset.dim!], parent = box.value.split(":")[0];
    if (box.checked) for (const v of [...set]) if (v !== box.value && (v === parent || v.startsWith(`${box.value}:`))) set.delete(v);
    set[box.checked ? "add" : "delete"](box.value);
    shown = 100;
    save();
    render();
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>(".exp");
    if (!b) return;
    e.preventDefault();
    open(b, b.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("click", (e) => { for (const m of menus) if (!m.contains(e.target as Node)) m.open = false; });
  render();
}
