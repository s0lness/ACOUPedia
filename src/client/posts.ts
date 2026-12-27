import { filterBar, options } from "./menus";
import { norm } from "./recherche";
import { load } from "./search";

const list = document.querySelector<HTMLElement>(".artlist");
if (list) {
  const root = document.querySelector<HTMLElement>("main")!, q = root.querySelector<HTMLInputElement>(".psearch")!, count = root.querySelector<HTMLElement>(".count")!;
  const posts = [...list.querySelectorAll<HTMLElement>(".plist > li")], series = [...root.querySelectorAll<HTMLElement>(".serpool > li")];
  const topics: string[] = JSON.parse(list.dataset.topics!);
  const params = new URLSearchParams(location.search);
  let slug = params.get("about") || "", about: Set<string> | null = null, title = slug;
  const texts = new Map<HTMLElement, string>(), idsOf = new Map<HTMLElement, string[]>();
  const memo = <T>(m: Map<HTMLElement, T>, e: HTMLElement, make: () => T) => m.get(e) ?? m.set(e, make()).get(e)!;
  const text = (e: HTMLElement) => memo(texts, e, () => norm(e.querySelector("a, .voir")!.textContent!));
  const ids = (e: HTMLElement) => memo(idsOf, e, () => (e.dataset.ids ? e.dataset.ids.split(" ") : [e.querySelector<HTMLElement>("a[data-id]")!.dataset.id!]));
  const facets = ["place", "period", "domain", "on"] as const;
  const tagged = (e: HTMLElement, d: string) => e.dataset[d]!.split(" ").filter(Boolean);
  const order: Record<string, (a: HTMLElement, b: HTMLElement) => number> = { d: (a, b) => b.dataset.d!.localeCompare(a.dataset.d!), a: (a, b) => a.dataset.k!.localeCompare(b.dataset.k!) };
  const el = (tag: string, cls: string, content: string | HTMLElement[]) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    x.append(...content);
    return x;
  };

  const save = () => {
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value);
    bar.write(p);
    if (slug) p.set("about", slug);
    opt.write(p);
    history.replaceState(null, "", (p.size ? `?${p}` : location.pathname) + location.hash);
  };
  const render = () => {
    const { sort, group } = opt.v, flip = opt.up ? -1 : 1, types = bar.picked.t, ws = norm(q.value).split(" ").filter(Boolean);
    opt.paint();
    const ofType = (v: string) => (v === "series" ? series : posts.filter((e) => e.dataset.type === v));
    const typed = () => (types.size ? [...types].flatMap(ofType) : posts);
    const fits = (e: HTMLElement, skip?: string) => facets.every((d) => d === skip || !bar.picked[d].size || tagged(e, d).some((x) => bar.picked[d].has(x)));
    const base = (e: HTMLElement) => ws.every((x) => text(e).includes(x)) && (!slug || (!!about && ids(e).some((i) => about!.has(i))));
    const counts: Record<string, Map<string, number>> = { t: new Map(), place: new Map(), period: new Map(), domain: new Map(), on: new Map() };
    for (const box of root.querySelectorAll<HTMLInputElement>(".dd[data-dim=t] input")) counts.t.set(box.value, ofType(box.value).filter((e) => fits(e) && base(e)).length);
    for (const e of typed()) if (base(e)) for (const d of facets) if (fits(e, d)) for (const x of tagged(e, d)) counts[d].set(x, (counts[d].get(x) ?? 0) + 1);
    bar.paint(counts, slug ? [[`About: ${title}`, () => { slug = ""; about = null; }]] : []);
    const keep = typed().filter((e) => fits(e) && base(e)).sort((a, b) => flip * order[sort](a, b));
    const unit = types.size === 1 && types.has("series") ? ["series", "series"] : types.has("series") ? ["item", "items"] : ["post", "posts"];
    count.textContent = `${keep.length.toLocaleString("en")} ${unit[keep.length === 1 ? 0 : 1]}`;
    const out: HTMLElement[] = [];
    if (group) {
      const groups = Map.groupBy(keep, (e) => e.dataset[group]!);
      const keys = group === "g" ? topics.filter((k) => groups.has(k)) : [...groups.keys()].sort((a, b) => (sort === "d" ? flip : 1) * b.localeCompare(a));
      for (const k of keys) out.push(el("h2", "", k), el("ul", "plist", groups.get(k)!));
    } else if (keep.length) out.push(el("ul", "plist", keep));
    if (!keep.length) out.push(el("p", "meta", "Nothing matches."));
    list.replaceChildren(...out);
  };
  const act = () => { save(); render(); };
  const bar = filterBar(root, act), opt = options(root, act);

  const type = params.get("type");
  if (type && [...root.querySelectorAll<HTMLInputElement>(".dd[data-dim=t] input")].some((box) => box.value === type)) bar.picked.t.add(type);
  q.value = params.get("q") ?? "";
  q.addEventListener("input", act);
  const hash = decodeURIComponent(location.hash.slice(1)), target = hash ? series.find((e) => e.dataset.series === hash) : undefined;
  if (target) bar.picked.t.add("series");
  render();
  if (slug) {
    fetch(`a/${slug[0]}.json`).then((r) => r.json()).then((d: Record<string, number[]>) => { about = new Set((d[slug] ?? []).map(String)); render(); });
    load().then((all) => { const x = all.find((x) => x.row[0] === slug); if (x) { title = x.row[1]; render(); } });
  }
  if (target) {
    target.querySelector<HTMLElement>(".voir")!.click();
    target.scrollIntoView({ block: "center" });
  }
}
