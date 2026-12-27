import { slugify, type Post } from "./corpus";
import { citedAuthors, type Authors } from "./authors";
import type { Hit, Name, Term, Work } from "./reference";

export type Kind = "topic" | "figure" | "author" | "state" | "place" | "institution" | "event" | "myth" | "thing" | "fiction" | "cat" | "other" | "term" | "work" | "series" | "post";
export type Article = { slug: string; title: string; domain?: string; kind?: string; role?: string; world?: string; period?: string; group: string; summary: string; postIds: Set<number> };
export type List = { slug: string; title: string; href: string; section: boolean; members: Entity[] };
export type Entity = {
  slug: string; title: string; kind: Kind; forms: string[]; gloss: string; hits: Hit[]; posts: Set<number>;
  world?: string; domain?: string; origin?: string; lang?: string; from?: string; universe?: string; era?: string; period?: string; cited?: Entity[]; was?: [string, string][]; italic?: boolean; role?: string;
  article?: Article; work?: Work; post?: Post; parts?: Post[];
  related: Entity[]; lists: List[]; aka: string[]; twins: Entity[];
};
export type Found = { at: number; len: number; e: Entity };

export const worldLabel: Record<string, string> = { roman: "Roman", greek: "Greek", other: "Other ancient", medieval: "Medieval", modern: "Modern", fiction: "Fictional" };
export const placeLabel: Record<string, string> = { greek: "Greek world", roman: "Roman world", europe: "Europe", mena: "Middle East and North Africa", asia: "Asia and the steppe", americas: "Americas", africa: "Africa", oceania: "Oceania and the Pacific", fiction: "Fictional worlds" };
export const subPlaceLabel: Record<string, Record<string, string>> = {
  europe: { britain: "Britain and Ireland", france: "France and the Low Countries", germany: "Germany and Central Europe", italy: "Italy", iberia: "Spain and Portugal", scandinavia: "Scandinavia", east: "Russia and Eastern Europe" },
  mena: { levant: "Mesopotamia and the Levant", egypt: "Egypt and Nubia", persia: "Persia and Iran", carthage: "Carthage and North Africa", arabia: "Arabia and the caliphates", anatolia: "Anatolia and the Ottomans" },
  asia: { steppe: "Steppe and Central Asia", east: "China, Japan and Korea", south: "India", southeast: "Southeast Asia" },
  americas: { us: "United States and Canada", indigenous: "Indigenous Americas", latin: "Latin America" },
};
export const epochLabel: Record<string, string> = { prehistory: "Prehistory", antiquity: "Antiquity", medieval: "Middle Ages", modern: "Modern" };
export const worldQuery: Record<string, string> = { roman: "place=roman", greek: "place=greek", other: "period=antiquity", medieval: "period=medieval", modern: "period=modern" };
export const rolePlural: Record<string, string> = { ruler: "Rulers and statesmen", commander: "Commanders and soldiers", religious: "Religious figures", maker: "Inventors, engineers and businessmen", private: "Private persons", ancient: "Ancient and medieval authors", historian: "Historians and classicists", strategist: "Strategists and military theorists", thinker: "Philosophers and scientists", writer: "Authors and commentators", artist: "Filmmakers, actors and artists", studio: "Publishers and studios" };
const fictionKind: Record<string, string> = { character: "myth", people: "state", place: "place", battle: "event", event: "event", thing: "thing" };
const universeOf: Record<string, string> = { "The Lord of the Rings": "middle-earth", "A Song of Ice and Fire": "westeros", Dune: "dune", "Star Wars": "star-wars" };
const universeName: Record<string, string> = { "middle-earth": "Middle-earth", westeros: "Westeros" };
export const regionLabel: Record<string, string> = { carthage: "Carthage and North Africa", egypt: "Egypt and Nubia", "near-east": "Near East", persia: "Persia", europe: "Iron Age Europe", steppe: "Steppe peoples", asia: "East and South Asia", "americas-africa": "Americas and Africa" };
export const periodLabel: Record<string, string> = { "roman-republic": "Roman Republic", "roman-empire": "Roman Empire", "late-antiquity": "Late antiquity", greece: "Archaic and classical Greece", hellenistic: "Hellenistic world" };
export const eraLabel: Record<string, string> = { "early-modern": "Early modern", "19th-century": "Long nineteenth century", ww1: "First World War", interwar: "Interwar", ww2: "Second World War", "cold-war": "Cold War", today: "Since 1991", ukraine: "War in Ukraine" };
export const medievalLabel: Record<string, string> = { "early-medieval": "Early Middle Ages", "high-medieval": "High Middle Ages", "late-medieval": "Late Middle Ages" };
export const fieldLabel: Record<string, Record<string, string>> = {
  military: { arms: "Arms and armour", units: "Units, ranks and command", wars: "Wars and battles", tactics: "Tactics and battle", fortification: "Fortification and siege", naval: "Naval and air warfare", logistics: "Logistics and recruitment", strategy: "Strategy and doctrine" },
  politics: { regimes: "Regimes and ideas", offices: "Offices and assemblies", law: "Law and courts", diplomacy: "Diplomacy", administration: "Administration and public finance", citizenship: "Citizenship" },
  society: { trade: "Trade, money and markets", classes: "Classes", farming: "Farming", textiles: "Textiles", values: "Values and culture", metals: "Metals and mining", family: "Family and household", population: "Population and health" },
  religion: { ritual: "Ritual and priesthood", gods: "Gods and myths", monotheism: "Christianity, Judaism and Islam" },
  scholarship: { method: "Method and theory", academia: "Academia", language: "Language and literature", sources: "Sources and reference works", games: "Games and popular history" },
};
export const scholars = new Set(["historian", "strategist", "thinker"]);
export const domainLabel: Record<string, string> = { military: "Military", politics: "Political and legal", society: "Economic and social", religion: "Religious", scholarship: "Scholarly" };
const kindPlural: Partial<Record<Kind, string>> = { term: "terms", figure: "people", author: "authors and scholars", state: "peoples and states", place: "places", institution: "institutions", event: "wars and events", myth: "gods, myths and literary figures", thing: "weapons, vehicles and ships" };
const qualifier: Record<Kind, string> = { topic: "topic", figure: "person", author: "author", state: "people", place: "place", institution: "institution", event: "event", myth: "myth", thing: "thing", fiction: "fiction", cat: "cat", other: "name", term: "term", work: "work", series: "series", post: "post" };
const reserved = ["index", "start", "timeline", "articles", "overviews", "bibliography", "all", "lists", "names", "glossary", "series", "search", "404", "con", "prn", "aux", "nul", ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i) => [`com${i}`, `lpt${i}`])];
const ownKind = new Set(["figure", "author", "place", "event", "state", "myth", "fiction", "cat"]);
const mergeKey = (s: string) => slugify(s).replace(/^the-/, "").replace(/s$/, "");
const surname = (by: string | null) => (by ?? "").split(/,| and | & |\(/)[0].trim().split(" ").at(-1) ?? "";
const partOfName = (text: string, t: RegExpMatchArray[], i: number) => {
  const next = t[i + 1], prev = t[i - 1], end = t[i].index! + t[i][0].length;
  if (next && text.slice(end, next.index) === " " && /^\p{Lu}/u.test(next[0])) return true;
  return !!prev && text.slice(prev.index! + prev[0].length, t[i].index) === " " && /^\p{Lu}/u.test(prev[0]) && !/[’']s$/.test(prev[0]) && !/(^|[.!?:;“"(]\s*)$/.test(text.slice(0, prev.index));
};
const addressKey = (e: Entity, suffix: string) => `${e.post ? e.post.id : e.title}|${e.kind}|${suffix}`;
const words = (s: string) => [...s.matchAll(/[\p{L}\p{N}]+(?:[’'\-.][\p{L}\p{N}]+)*/gu)];

export function buildEntities(src: {
  articles: Article[]; names: Name[]; terms: Term[]; works: Work[]; posts: Post[]; series: [string, Post[]][];
  aliases: Record<string, string>; addresses: Record<string, string>; held: string[]; authors: Authors; placeOf: (w: Work) => [string, string] | undefined; warn: (problem: string) => void; isForeign: (t: Term) => boolean; workGloss: (w: Work) => string; seriesGloss: (name: string) => string; postTitle: (p: Post) => string; postGloss: (p: Post) => string;
}) {
  const all: Entity[] = [];
  const byKey = new Map<string, Entity>();
  const named = new Set<Entity>();
  const make = (e: Partial<Entity> & Pick<Entity, "title" | "kind">): Entity => {
    const x: Entity = { slug: "", forms: [e.title], gloss: "", hits: [], posts: new Set(), related: [], lists: [], aka: [], twins: [], ...e };
    all.push(x);
    return x;
  };
  const addHits = (e: Entity, hits: Hit[]) => {
    const seen = new Set(e.hits.map((h) => h.post + h.quote));
    for (const h of hits) if (!seen.has(h.post + h.quote)) { seen.add(h.post + h.quote); e.hits.push(h); }
  };
  const size = (x: { hits: Hit[] }) => new Set(x.hits.map((h) => h.post)).size;
  const bySize = <T extends { hits: Hit[] }>(l: T[]) => l.toSorted((a, b) => size(b) - size(a));

  for (const a of src.articles) byKey.set(mergeKey(a.title), make({ slug: a.slug, title: a.title, kind: (a.kind ?? "topic") as Kind, role: a.role, world: a.world, period: a.period, gloss: a.summary, article: a, domain: a.domain }));

  const tales = Map.groupBy(src.names.filter((n) => n.cat === "fiction" && n.work), (n) => n.work!);
  const universeIn = (work: string | null) => universeOf[work ?? ""] ?? ((tales.get(work ?? "")?.length ?? 0) >= 5 ? slugify(work!) : "other");
  const universes: Record<string, string> = Object.fromEntries([...[...tales].filter(([w]) => universeIn(w) !== "other").sort((a, b) => b[1].length - a[1].length).map(([w]) => [universeIn(w), universeName[universeIn(w)] ?? w]), ["other", "Other fiction"]]);
  for (const t of bySize(src.terms)) {
    const key = mergeKey(t.term);
    const e = byKey.get(key) ?? make({ title: t.term, kind: "term", gloss: t.gloss });
    Object.assign(e, { kind: "term", world: t.world, domain: t.domain, origin: t.kind, lang: t.lang, italic: src.isForeign(t) });
    if (t.world === "fiction") Object.assign(e, { from: t.work, universe: universeIn(t.work ?? null) });
    e.forms.push(...t.forms);
    addHits(e, t.hits);
    byKey.set(key, e);
  }

  for (const n of bySize(src.names)) {
    const key = mergeKey(n.name);
    const bare = byKey.get(mergeKey(n.name.replace(/^(the |battle of |siege of )+/i, "")));
    const found = byKey.get(key) ?? (bare?.article ? bare : undefined);
    const gloss = n.desc;
    const cat = n.cat === "fiction" ? (fictionKind[n.sub ?? ""] ?? "myth") : n.cat;
    const e = found && !named.has(found) ? found : make({ title: n.name, kind: cat === "coined" ? "term" : (cat as Kind), gloss });
    if (n.cat === "coined") Object.assign(e, { origin: "coined", domain: "society" });
    named.add(e);
    if (ownKind.has(cat) || e.kind === "topic") e.kind = cat === "other" && e.article ? "topic" : (cat as Kind);
    e.world ??= n.world;
    e.period ??= n.period;
    e.gloss ||= gloss;
    if (n.cat === "fiction") Object.assign(e, { world: "fiction", from: n.work ?? e.from, universe: universeIn(n.work) });
    if (n.cat === "cat") e.world = "modern";
    if ((n.cat === "figure" || n.cat === "author") && n.sub) e.role = n.sub;
    e.forms.push(...n.forms);
    if (n.was) (e.was ??= []).push(...n.was);
    addHits(e, n.hits);
    if (!byKey.has(key)) byKey.set(key, e);
  }

  const redirects: [string, Entity][] = [];
  for (const [from, to] of Object.entries(src.aliases)) {
    const plain = (e: Entity) => !e.work && !e.post && !e.parts;
    const target = all.find((e) => e.article?.slug === to) ?? all.find((e) => e.title === to && plain(e));
    const sources = all.filter((e) => e.title === from && e !== target && plain(e) && !e.article);
    if (!target) { src.warn(`data/aliases.json: "${from}" points to "${to}", which does not exist`); continue; }
    if (!sources.length) { target.aka.push(from); redirects.push([slugify(from), target]); }
    for (const s of sources) {
      target.aka.push(s.title);
      target.forms.push(...s.forms);
      addHits(target, s.hits);
      target.world ??= s.world;
      target.role ??= s.role;
      if (target.kind === "topic") target.kind = s.kind;
      all.splice(all.indexOf(s), 1);
      redirects.push([slugify(s.title), target]);
    }
  }

  const workEntity = new Map(src.works.map((w) => [w, make({ title: w.title, kind: "work", gloss: src.workGloss(w), work: w, hits: w.hits })]));
  const people = new Map<string, Entity>(), late = new Set<Entity>();
  for (const e of all) if (e.kind === "figure" || e.kind === "author" || e.kind === "institution" || e.kind === "topic") for (const f of [...e.forms, ...e.aka]) if (!people.has(slugify(f))) people.set(slugify(f), e);
  const top = (l: string[]) => [...Map.groupBy(l, (x) => x)].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  for (const a of citedAuthors(src.works, src.authors)) {
    const ws = bySize(a.works), more = ws.length - 1;
    const e = people.get(slugify(a.name)) ?? (a.page ? make({ title: a.name, ...(a.role === "institution" ? { kind: "institution" as const } : { kind: "author" as const, role: a.role }), gloss: `Cited on the blog for ${ws[0].title}${more ? ` and ${more} other work${more > 1 ? "s" : ""}` : ""}.` }) : undefined);
    if (!e) continue;
    if (!e.hits.length) late.add(e);
    if (e.kind === "topic") Object.assign(e, { kind: "author", role: a.role });
    e.cited = ws.map((w) => workEntity.get(w)!);
    for (const w of ws) for (const h of w.hits) e.posts.add(h.post);
    if (e.world) continue;
    const places = ws.map(src.placeOf).filter((p) => !!p);
    e.world = top(places.map((p) => p[0]));
    e.era = top(places.filter((p) => p[0] === e.world && p[1]).map((p) => p[1]));
  }
  for (const [name, parts] of src.series) make({ title: name, kind: "series", gloss: src.seriesGloss(name), parts, posts: new Set(parts.map((p) => p.id)) });
  for (const p of src.posts) make({ title: src.postTitle(p), kind: "post", gloss: src.postGloss(p), post: p, posts: new Set([p.id]) });

  for (const e of all) {
    for (const id of e.article?.postIds ?? []) e.posts.add(id);
    for (const h of e.hits) e.posts.add(h.post);
    e.forms = [...new Set(e.forms)];
  }

  const taken = new Set([...reserved, ...src.held, ...src.articles.map((a) => a.slug)]);
  const rank = (e: Entity) => (late.has(e) ? 4 : e.kind === "post" ? 3 : e.kind === "series" ? 2 : e.kind === "work" ? 1 : 0);
  const suffix = (e: Entity) => (e.work ? slugify(surname(e.work.by) || e.work.medium) : e.from ? slugify(e.from).slice(0, 30) : e.post ? e.post.date.slice(0, 4) : qualifier[e.kind]);
  const addresses: Record<string, string> = {};
  const settle = (e: Entity, slug: string) => { taken.add(slug); e.slug = slug; addresses[addressKey(e, suffix(e))] = slug; };
  const queue = all.filter((x) => !x.slug).sort((a, b) => rank(a) - rank(b) || b.posts.size - a.posts.size || a.title.localeCompare(b.title));
  for (const e of queue) {
    const kept = src.addresses[addressKey(e, suffix(e))];
    if (kept && !taken.has(kept)) settle(e, kept);
  }
  for (const e of queue.filter((x) => !x.slug)) {
    const base = slugify(e.title).slice(0, 80).replace(/-+$/, "") || "page";
    const q = suffix(e);
    let slug = taken.has(base) || base.startsWith("list-") ? `${base}-${q}` : base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${q}-${i}`;
    settle(e, slug);
  }
  for (const e of all) for (const [t, cat] of e.was ?? []) redirects.push([slugify(t).slice(0, 80).replace(/-+$/, ""), e], [`${slugify(t).slice(0, 80).replace(/-+$/, "")}-${qualifier[cat as Kind] ?? "name"}`, e]);
  for (const e of all) for (const t of e.work?.was ?? []) redirects.push([slugify(t).slice(0, 80).replace(/-+$/, ""), e], [`${slugify(t).slice(0, 80).replace(/-+$/, "")}-${slugify(surname(e.work!.by) || e.work!.medium)}`, e]);

  for (const group of Map.groupBy(all.filter((e) => !e.post), (e) => slugify(e.title)).values()) {
    if (group.length > 1) for (const e of group) e.twins = group.filter((o) => o !== e);
  }

  const listBy = new Map<string, List>();
  const put = (title: string, href: string, e: Entity, section = false) => {
    const slug = "list-" + slugify(title);
    (listBy.get(slug) ?? listBy.set(slug, { slug, title, href, section, members: [] }).get(slug)!).members.push(e);
  };
  for (const e of all) {
    if (e.article) put(e.article.group, "articles", e, true);
    const world = worldLabel[e.world ?? ""], plural = kindPlural[e.kind];
    if (e.role) {
      put(rolePlural[e.role], `all?kind=${e.kind}:${e.role}`, e);
      if (world && !scholars.has(e.role)) put(e.role === "ancient" ? `${world} authors` : `${world} ${rolePlural[e.role].toLowerCase()}`, `all?kind=${e.kind}:${e.role}&${worldQuery[e.world!]}`, e);
    } else if (world && plural && e.world !== "fiction") put(`${world} ${plural}`, `all?kind=${e.kind}&${worldQuery[e.world!]}`, e);
    if (e.kind === "term") {
      if (domainLabel[e.domain ?? ""]) put(`${domainLabel[e.domain!]} terms`, `all?kind=term&domain=${e.domain}`, e);
      if (world && domainLabel[e.domain ?? ""]) put(`${world} ${domainLabel[e.domain!].toLowerCase()} terms`, `all?kind=term&${worldQuery[e.world!]}&domain=${e.domain}`, e);
      if (e.origin === "coined") put("Terms coined by Devereaux", "all?kind=term:coined", e);
      if (e.origin === "foreign" && e.lang && e.lang !== "English") put(`${e.lang}-language terms`, `all?kind=term:${slugify(e.lang)}`, e);
    }
    if (e.from) put(`Names from ${e.from}`, `all?place=fiction${e.universe && e.universe !== "other" ? `:${e.universe}` : ""}`, e);
  }
  const lists = [...listBy.values()].filter((l) => l.section || l.members.length >= 5);
  for (const l of lists) {
    l.members.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
    for (const e of l.members) e.lists.push(l);
  }

  const pages = all.filter((e) => e.kind !== "post" && e.kind !== "series").sort((a, b) => b.posts.size - a.posts.size);
  const exact = new Map<string, Entity>(), lower = new Map<string, Entity>();
  for (const e of pages) {
    for (const form of [...e.forms, ...e.aka]) {
      const clean = form.replace(/^the /i, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
      const key = words(clean).map((m) => m[0]).join(" ");
      const single = !key.includes(" "), cased = /\p{Lu}/u.test(key);
      if (key.length < 4 || key.split(" ").length > 6 || /^\d+$/.test(key)) continue;
      if (single && (e.kind === "work" || (!cased && !e.italic && e.origin !== "coined"))) continue;
      const map = cased ? exact : lower;
      if (!map.has(key)) map.set(key, e);
    }
  }
  const shortOf = (e: Entity) => words(e.title.split(/[:(]/)[0].replace(/^the /i, "").trim()).map((m) => m[0]).join(" ");
  const titles = pages.map((e) => words(e.title).map((m) => m[0]).join(" "));
  const shorts = new Map<string, number>();
  for (const e of pages) if (e.kind === "work") shorts.set(shortOf(e), (shorts.get(shortOf(e)) ?? 0) + 1);
  for (const e of pages) {
    if (e.kind !== "work") continue;
    const key = shortOf(e), n = key.split(" ").length;
    if (n < 3 || n > 6 || !/\p{Lu}/u.test(key) || exact.has(key) || shorts.get(key)! > 1) continue;
    if (titles.filter((t) => t.includes(key)).length === 1) exact.set(key, e);
  }
  const find = (text: string): Found[] => {
    const t = words(text), out: Found[] = [];
    for (let i = 0; i < t.length; i++) {
      for (let n = Math.min(6, t.length - i); n >= 1; n--) {
        const last = t[i + n - 1];
        const raw = text.slice(t[i].index, last.index + last[0].length);
        if (n > 1 && /[^\p{L}\p{N}’'\-.: ]/u.test(raw)) continue;
        const head = t.slice(i, i + n - 1).map((m) => m[0]);
        const tail = last[0].replace(/[’']s$/, "");
        const variants = [last[0], tail, tail.length > 4 && tail.endsWith("s") ? tail.slice(0, -1) : tail].map((w) => [...head, w].join(" "));
        let e: Entity | undefined;
        for (const v of variants) if ((e = exact.get(v) ?? lower.get(v.toLowerCase()))) break;
        if (e && n === 1 && /^\p{Lu}/u.test(raw) && partOfName(text, t, i)) e = undefined;
        if (e && raw.includes(":") && !e.forms.some((f) => f.includes(":"))) e = undefined;
        if (e) {
          out.push({ at: t[i].index, len: raw.length, e });
          i += n - 1;
          break;
        }
      }
    }
    return out;
  };

  const inPost = new Map<number, Entity[]>();
  for (const e of pages) for (const p of e.posts) (inPost.get(p) ?? inPost.set(p, []).get(p)!).push(e);
  for (const e of pages) {
    const shared = new Map<Entity, number>();
    for (const p of e.posts) for (const o of inPost.get(p)!) if (o !== e && o.kind !== "work") shared.set(o, (shared.get(o) ?? 0) + 1);
    const quoted = new Set(e.hits.flatMap((h) => find(h.quote).map((m) => m.e)));
    e.related = [...shared]
      .filter(([o, n]) => quoted.has(o) || n >= Math.min(2, e.posts.size))
      .map(([o, n]) => [o, (n / Math.sqrt(e.posts.size * o.posts.size)) * (o.world && o.world === e.world ? 1.3 : 1) * (o.article ? 1.25 : 1) + (quoted.has(o) ? 0.5 : 0)] as const)
      .filter(([, s]) => s >= 0.15)
      .sort((a, b) => b[1] - a[1] || b[0].posts.size - a[0].posts.size)
      .slice(0, 8)
      .map(([o]) => o);
  }

  return { all, addresses, lists, universes, find, inPost, redirects: redirects.filter(([from], i) => !taken.has(from) && redirects.findIndex((r) => r[0] === from) === i) };
}
