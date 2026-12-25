import { filterBar, options } from "./menus";
import { paintRead } from "./read";
import { norm } from "./recherche";
import { load, rank, rowLink, type Row } from "./search";

const root = document.querySelector<HTMLElement>(".browse");
if (root) {
  const q = root.querySelector<HTMLInputElement>(".psearch")!, list = root.querySelector<HTMLElement>(".blist")!, count = root.querySelector<HTMLElement>(".count")!;
  const more = root.querySelector<HTMLButtonElement>(".more")!;
  const keys: Record<string, (r: Row) => string[]> = { kind: (r) => (r[9] ? [r[2], `${r[2]}:${r[9]}`] : [r[2]]), place: (r) => [...new Set([r[5].split(":")[0], r[5]])], period: (r) => [...new Set([r[10].split(":")[0], r[10]])], domain: (r) => r[6].split(" ") };
  const params = new URLSearchParams(location.search);
  const old = params.get("world");
  if (old) {
    const [w, sub] = old.split(":");
    const to: Record<string, [string, string]> = { roman: ["place", "roman"], greek: ["place", "greek"], fiction: ["place", sub ? `fiction:${sub}` : "fiction"], other: ["period", "antiquity"], medieval: ["period", sub ? `medieval:${sub}` : "medieval"], modern: ["period", sub ? `modern:${sub}` : "modern"] };
    params.delete("world");
    if (to[w]) params.set(...to[w]);
    history.replaceState(null, "", `?${params}`);
  }
  const act = () => { shown = 100; save(); render(); };
  const bar = filterBar(root, act), picked = bar.picked, opt = options(root, act);
  let shown = 100;
  q.value = params.get("q") ?? "";

  const save = () => {
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value);
    bar.write(p);
    opt.write(p);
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
    const flip = opt.up ? -1 : 1;
    keep.sort(opt.v.sort === "a" ? (a, b) => flip * a.title.localeCompare(b.title) : (a, b) => flip * (b.row[4] - a.row[4]) || a.title.localeCompare(b.title));
    count.textContent = `${keep.length.toLocaleString("en")} ${keep.length === 1 ? "entry" : "entries"}`;
    list.replaceChildren(...keep.slice(0, shown).map((x) => { const li = document.createElement("li"); li.append(rowLink(x.row, "")); return li; }));
    more.hidden = keep.length <= shown;
    opt.paint();
    paintRead(list);
  };

  q.addEventListener("input", act);
  more.addEventListener("click", () => { shown += 200; render(); });
  render();
}
