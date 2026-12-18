import { filterBar } from "./menus";
import { load, norm, rank, rowLink, type Row } from "./search";

const root = document.querySelector<HTMLElement>(".browse");
if (root) {
  const q = root.querySelector<HTMLInputElement>(".psearch")!, list = root.querySelector<HTMLElement>(".blist")!, count = root.querySelector<HTMLElement>(".count")!;
  const more = root.querySelector<HTMLButtonElement>(".more")!, sorts = [...root.querySelectorAll<HTMLButtonElement>(".bsort button")];
  const keys: Record<string, (r: Row) => string[]> = { kind: (r) => (r[9] ? [r[2], `${r[2]}:${r[9]}`] : [r[2]]), world: (r) => (r[10] ? [r[5], `${r[5]}:${r[10]}`] : [r[5]]), domain: (r) => r[6].split(" ") };
  const params = new URLSearchParams(location.search);
  const bar = filterBar(root, () => { shown = 100; save(); render(); }), picked = bar.picked;
  let sort = params.get("sort") === "a" ? "a" : "n", up = params.get("dir") === "up", shown = 100;
  q.value = params.get("q") ?? "";

  const save = () => {
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value);
    bar.write(p);
    if (sort !== "n") p.set("sort", sort);
    if (up) p.set("dir", "up");
    history.replaceState(null, "", p.size ? `?${p}` : location.pathname);
  };

  const render = async () => {
    const all = (await load()).filter((x) => x.row[2] !== "post" && x.row[2] !== "series");
    const text = norm(q.value).trim(), ws = text.split(/\s+/).filter(Boolean);
    const found = ws.length ? rank(all, text, ws).map(([x]) => x) : all;
    const pass = (r: Row, skip?: string) => Object.entries(picked).every(([dim, set]) => dim === skip || !set.size || keys[dim](r).some((k) => set.has(k)));
    const counts: Record<string, Map<string, number>> = {};
    for (const dim of Object.keys(picked)) {
      const n = (counts[dim] = new Map<string, number>());
      for (const x of found) if (pass(x.row, dim)) for (const k of keys[dim](x.row)) n.set(k, (n.get(k) ?? 0) + 1);
    }
    bar.paint(counts);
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
    (window as any).paintRead?.(list);
  };

  q.addEventListener("input", () => { shown = 100; save(); render(); });
  more.addEventListener("click", () => { shown += 200; render(); });
  for (const b of sorts) b.addEventListener("click", () => { if (b.dataset.sort === sort) up = !up; else { sort = b.dataset.sort!; up = false; } shown = 100; save(); render(); });
  render();
}
