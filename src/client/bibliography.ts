import { jumpLink } from "../corpus";
import { filterBar, options } from "./menus";
import { paintRead } from "./read";
import { near, norm } from "./recherche";

type Quote = [text: string, ref: string, recommended?: number];
type Data = { posts: Record<string, [title: string, date: string, link: string]>; hits: [post: number, ...Quote][][] };

const list = document.querySelector<HTMLElement>(".reflist");
if (list) {
  const root = document.querySelector<HTMLElement>("main")!, q = root.querySelector<HTMLInputElement>(".psearch")!, count = root.querySelector<HTMLElement>(".count")!;
  const entries = [...list.querySelectorAll<HTMLElement>(":scope > .post")];
  const menus = [...root.querySelectorAll<HTMLElement>(".dd[data-dim]")], dims = menus.map((m) => m.dataset.dim!);
  const axis = Object.fromEntries(menus.map((m) => [m.dataset.dim!, [...m.querySelectorAll<HTMLInputElement>("input")].map((box) => [box.value, box.parentElement!.querySelector(".l")!.textContent!] as const)]));
  const titles = new Map<HTMLElement, string>();
  const order: Record<string, (a: HTMLElement, b: HTMLElement) => number> = { n: (a, b) => +b.dataset.n! - +a.dataset.n! || a.dataset.a!.localeCompare(b.dataset.a!), a: (a, b) => a.dataset.a!.localeCompare(b.dataset.a!) };
  const hit = (s: string, ws: string[], fuzzy: boolean) => ws.every((x) => s.includes(x) || (fuzzy && x.length >= 4 && s.split(" ").some((t) => near(x, t))));
  const el = (tag: string, cls: string, text = "") => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    x.textContent = text;
    return x;
  };

  const render = () => {
    const { sort, group } = opt.v, flip = opt.up ? -1 : 1, ws = norm(q.value).split(" ").filter(Boolean);
    opt.paint();
    const pass = (e: HTMLElement, skip?: string) => dims.every((d) => d === skip || !picked[d].size || e.dataset[d]!.split(" ").some((v) => picked[d].has(v)));
    const counts = Object.fromEntries(dims.map((d) => [d, new Map<string, number>()]));
    for (const e of ws.length ? entries.filter((e) => hit(e.dataset.s!, ws, false)) : entries) for (const d of dims) if (pass(e, d)) for (const v of e.dataset[d]!.split(" ")) counts[d].set(v, (counts[d].get(v) ?? 0) + 1);
    bar.paint(counts);
    let keep = entries.filter((e) => pass(e) && hit(e.dataset.s!, ws, false)), fuzzy = false;
    if (!keep.length && ws.length) {
      keep = entries.filter((e) => pass(e) && hit(e.dataset.s!, ws, true));
      fuzzy = keep.length > 0;
    }
    count.textContent = `${keep.length.toLocaleString("en")} ${keep.length === 1 ? "work" : "works"}`;
    const rank = (e: HTMLElement) => {
      if (!ws.length) return 0;
      const t = titles.get(e) ?? titles.set(e, norm(e.querySelector(".voir")!.textContent!)).get(e)!;
      return ws.every((x) => t.split(" ").some((y) => y.startsWith(x))) ? 0 : ws.every((x) => t.includes(x)) ? 1 : 2;
    };
    const by = (a: HTMLElement, b: HTMLElement) => rank(a) - rank(b) || flip * order[sort](a, b);
    const out: HTMLElement[] = [];
    if (fuzzy) out.push(el("p", "meta", "No exact match. Close spellings:"));
    const key = !group || picked[group]?.size === 1 ? "" : group;
    list.dataset.g = key;
    list.toggleAttribute("data-one", picked.t?.size === 1);
    if (key === "by") {
      const groups = new Map<string, HTMLElement[]>(), posts = new Map<string, Set<string>>();
      for (const e of keep) for (const name of e.dataset.by ? e.dataset.by.split("|") : [""]) {
        (groups.get(name) ?? groups.set(name, []).get(name)!).push(e);
        const seen = posts.get(name) ?? posts.set(name, new Set()).get(name)!;
        for (const id of e.dataset.p!.split(" ")) seen.add(id);
      }
      const total = (name: string) => posts.get(name)!.size, placed = new Set<HTMLElement>();
      const names = [...groups.keys()].filter(Boolean).sort((x, y) => flip * (sort === "n" ? total(y) - total(x) : 0) || flip * x.localeCompare(y));
      for (const name of groups.has("") ? [...names, ""] : names) {
        const h = el("h2", "", name || "No author");
        h.dataset.posts = `${total(name)} ${total(name) === 1 ? "post" : "posts"}`;
        out.push(h, ...groups.get(name)!.sort(by).map((e) => {
          if (!placed.has(e)) return placed.add(e), e;
          const copy = e.cloneNode(true) as HTMLElement;
          copy.removeAttribute("id");
          return copy;
        }));
      }
    } else if (key) {
      const groups = Map.groupBy(keep, (e) => (e.dataset[key] || "").split(" ")[0]), known = axis[key].map(([k]) => k), label = new Map(axis[key]);
      for (const k of [...known.filter((k) => groups.has(k)), ...[...groups.keys()].filter((k) => !known.includes(k))]) {
        const h = el("h2", "", label.get(k) || (key === "x" ? "No single period" : "Other"));
        out.push(h, ...groups.get(k)!.sort(by));
      }
    } else out.push(...keep.sort(by));
    if (!keep.length) out.push(el("p", "meta", "Nothing matches."));
    list.replaceChildren(...out);
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value);
    bar.write(p);
    opt.write(p);
    history.replaceState(null, "", (p.size ? `?${p}` : location.pathname) + location.hash);
  };
  const bar = filterBar(root, render), picked = bar.picked, opt = options(root, render);

  let data: Promise<Data> | undefined;
  const fetchData = () => (data ??= fetch("bibliography.json").then((r) => r.json()));
  for (const ev of ["pointerover", "touchstart", "focusin"]) list.addEventListener(ev, fetchData, { once: true, passive: true });
  q.addEventListener("focus", fetchData, { once: true });
  q.addEventListener("input", render);

  const item = (d: Data, id: number, quotes: Quote[]) => {
    const [title, date, link] = d.posts[id] ?? ["", "", ""];
    const li = el("li", ""), body = el("span", "");
    body.append(el("span", "src", title.replace(/^Collections: /, "")));
    for (const [text, ref, recommended] of quotes) {
      const box = el("span", "q"), go = el("a", "go") as HTMLAnchorElement;
      if (recommended) box.append(el("span", "rec", "recommendation"), " ");
      box.append(`“${text}”${ref ? " " : ""}`);
      if (ref) box.append(el("span", "meta", ref));
      go.href = jumpLink(link, text);
      go.dataset.id = String(id);
      go.target = "_blank";
      go.rel = "noopener";
      go.setAttribute("aria-label", "Read in context");
      box.append(" ", go);
      body.append(box);
    }
    li.append(el("span", "meta", date.slice(0, 4)), body);
    return li;
  };
  list.addEventListener("click", async (e) => {
    const toggle = (e.target as Element).closest<HTMLElement>(".post > .voir");
    if (!toggle) return;
    const post = toggle.parentElement!, ul = post.querySelector("ul")!;
    if (ul.childElementCount) return;
    const d = await fetchData();
    const groups: [number, Quote[]][] = [];
    for (const [id, ...quote] of d.hits[+post.dataset.i!]) {
      const last = groups.at(-1);
      if (last && last[0] === id) last[1].push(quote);
      else groups.push([id, [quote]]);
    }
    const recommends = (g: [number, Quote[]]) => (g[1].some((x) => x[2]) ? 1 : 0);
    groups.sort((a, b) => recommends(b) - recommends(a));
    for (const g of groups) ul.append(item(d, ...g));
    paintRead(ul);
  });

  q.value = new URLSearchParams(location.search).get("q") ?? "";
  render();
  const target = entries.find((e) => e.id === location.hash.slice(1));
  const toggle = target?.querySelector<HTMLElement>(":scope > .voir");
  if (target && toggle) {
    q.value = "";
    for (const d of dims) picked[d].clear();
    render();
    toggle.click();
    target.scrollIntoView({ block: "center" });
  }
}
