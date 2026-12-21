import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

export type Hit = { post: number; quote: string; ref?: string | null; stance?: string; depth?: string };
export type Work = { key: string; kind: string; medium: string; title: string; author: string | null; by: string | null; year: number | null; period: string; recommended: boolean; hits: Hit[]; was?: string[] };
export type Name = { key: string; world: string; type: string; cat: string; sub: string | null; name: string; desc: string; work: string | null; period: string; forms: string[]; hits: Hit[]; was?: [string, string][] };
export type Term = { key: string; world: string; domain: string; work?: string; term: string; lang: string; gloss: string; kind: string; forms: string[]; hits: Hit[] };

const norm = (s: string | null) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const surname = (a: string | null) => (a ? norm(a.split(/,| and | & |\(/)[0]).split(" ").filter((w) => !/^(eds?|trans|jr)$/.test(w)).at(-1) ?? "" : "");
const workAlias: Record<string, string> = {
  "bellum gallicum": "commentarii de bello gallico", "de bello gallico": "commentarii de bello gallico", "gallic war": "commentarii de bello gallico",
  "bellum civile": "commentarii de bello civili", "bella civilia": "civil wars", "constitution of the lacedaemonians": "lacedaemonion politeia",
  "divus augustus": "life of augustus", "divus julius": "life of julius caesar", "empire of honor": "empire of honour",
};
const titleKey = (t: string, split: boolean) => {
  const k = norm((split ? t.split(/[:(]/)[0] : t.replace(/\s*\([^)]*\)\s*$/, "")).replace(/&/g, " and ")).replace(/^(the|a|an|le|la|les|die|der) /, "");
  return workAlias[k] ?? k;
};
const family = (k: string) => (["book", "article", "document"].includes(k) ? "scholarship" : k);
const top = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
const bump = (m: Map<string, number>, k: string | null | undefined, n = 1) => k && m.set(k, (m.get(k) ?? 0) + n);
const alias: Record<string, string> = {
  "ollie oliver": "ollie", oliver: "ollie", "lucius cornelius sulla": "sulla", "hannibal barca": "hannibal", "napoleon bonaparte": "napoleon",
  "seleucus i nicator": "seleucus i", "mithridates vi eupator": "mithridates vi", "cleopatra vii philopator": "cleopatra vii", "justinian i": "justinian",
  "leonidas i": "leonidas", "agesilaus ii": "agesilaus", "lucius licinius lucullus": "lucullus", "livia drusilla": "livia", "marcus junius brutus": "brutus",
  "greco persian wars": "persian wars", "global war on terror": "war on terror", "first gulf war": "gulf war", "pelennor fields": "pelennor",
  "la tene culture": "la tene", "qing dynasty": "qing", "bagradas river": "bagradas", "dutch east india company voc": "dutch east india company",
};
const periodFix: Record<string, string> = { egypt: "near-east", "ancient-near-east": "near-east", china: "transhistorical", iberia: "roman-republic", byzantium: "medieval" };
const namesakes: Record<string, string> = {
  "bertha of holland": "bertha of holland", "philip ii of spain": "philip ii of spain", "philip v of france": "philip v of france", "demetrius of pharos": "demetrius of pharos",
  "maurice byzantine emperor": "maurice byzantine emperor", "marcus aemilius lepidus censor 179": "marcus aemilius lepidus censor 179", "marcus aemilius lepidus cos 78": "marcus aemilius lepidus cos 78",
  "tiberius sempronius gracchus father": "tiberius gracchus the elder", "tiberius sempronius gracchus the elder": "tiberius gracchus the elder", "tiberius sempronius gracchus elder": "tiberius gracchus the elder",
  "siege of plataea": "siege of plataea", "siege of plataea 429 bc": "siege of plataea", "siege of acre 1291": "acre 1291", "sack of rome 1527": "rome 1527",
  "battle of chaeronea 86 bc": "chaeronea 86 bc", "battle of dyrrhachium 1081": "dyrrhachium 1081", "battle of amphipolis 424 bc": "amphipolis 424 bc", "demetrius son of philip v": "demetrius son of philip v",
  "gaius cassius longinus consul 171 bc": "gaius cassius longinus consul 171 bc", "marcus livius drusus tribune 91 bc": "marcus livius drusus tribune 91 bc", "publius licinius crassus consul 171 bc": "publius licinius crassus consul 171 bc", "lucius valerius flaccus consul 86 bc": "lucius valerius flaccus consul 86 bc", "publius decius mus consul 279 bc": "publius decius mus consul 279 bc", "lucius gladiator ii": "lucius gladiator ii",
};
const nameKey = (type: string, name: string) => {
  if (namesakes[norm(name)]) return namesakes[norm(name)];
  let k = norm(name.replace(/\s*\([^)]*\)\s*$/, "")).replace(/^the /, "").replace(/ the great$/, "");
  if (type === "person") k = k.replace(/ of [a-z]+$/, "");
  if (["battle", "war"].includes(type)) k = k.replace(/^(battle|siege|sack) of (the )?/, "");
  return alias[k] ?? k;
};

const fallbackCat: Record<string, string> = { person: "figure", people: "state", place: "place", institution: "institution", battle: "event", war: "event", character: "fiction", "fictional-people": "fiction", pet: "cat", other: "other" };
const readMap = async <T>(u: URL): Promise<Record<string, T>> => (existsSync(u) ? JSON.parse(await readFile(u, "utf8")) : {});

export const postCount = (e: { hits: Hit[] }) => new Set(e.hits.map((h) => h.post)).size;

export async function loadReference(dir: URL) {
  const files = (await readdir(dir)).filter((f) => /^\d+\.json$/.test(f));
  const W = new Map<string, { titles: Map<string, number>; authors: Map<string, number>; years: Map<string, number>; periods: Map<string, number>; topics: Map<string, number>; kind: string; hits: Hit[] }>();
  const N = new Map<string, { names: Map<string, number>; descs: Map<string, number>; works: Map<string, number>; periods: Map<string, number>; type: string; hits: Hit[] }>();
  const T = new Map<string, { terms: Map<string, number>; glosses: Map<string, number>; langs: Map<string, number>; coined: boolean; hits: Hit[] }>();
  for (const f of files) {
    const j = JSON.parse(await readFile(new URL(f, dir), "utf8"));
    for (const w of j.works) {
      if (!w.title) continue;
      const k = family(w.kind) + "|" + surname(w.author) + "|" + titleKey(w.title, family(w.kind) === "scholarship");
      const e = W.get(k) ?? W.set(k, { titles: new Map(), authors: new Map(), years: new Map(), periods: new Map(), topics: new Map(), kind: w.kind, hits: [] }).get(k)!;
      bump(e.titles, w.title); bump(e.authors, w.author); bump(e.years, w.year ? String(w.year) : null); bump(e.periods, periodFix[w.period] ?? w.period);
      for (const t of w.topics ?? []) bump(e.topics, t);
      e.hits.push({ post: j.post, quote: w.quote, ref: w.ref, stance: w.stance });
    }
    for (const n of j.names) {
      const fic = ["character", "fictional-people"].includes(n.type);
      const k = (fic ? "fic" : ["battle", "war"].includes(n.type) ? "bat" : n.type) + "|" + nameKey(n.type, n.name);
      const e = N.get(k) ?? N.set(k, { names: new Map(), descs: new Map(), works: new Map(), periods: new Map(), type: n.type, hits: [] }).get(k)!;
      bump(e.names, n.name); bump(e.descs, n.desc); bump(e.works, n.work); bump(e.periods, periodFix[n.period] ?? n.period);
      e.hits.push({ post: j.post, quote: n.quote, depth: n.depth });
    }
    for (const t of j.terms) {
      const k = norm(t.term) || t.term.toLowerCase();
      const e = T.get(k) ?? T.set(k, { terms: new Map(), glosses: new Map(), langs: new Map(), coined: false, hits: [] }).get(k)!;
      bump(e.terms, t.term); bump(e.glosses, t.gloss); bump(e.langs, t.lang);
      e.coined ||= !!t.coined;
      e.hits.push({ post: j.post, quote: t.quote });
    }
  }
  const creators = await readMap<{ by: string | null; year: number | null }>(new URL("creators.json", dir));
  const nameMap = await readMap<{ cat: string; merge: string | null; work: string | null; sub: string | null; drop: boolean; name?: string; desc?: string }>(new URL("names-map.json", dir));
  const termMap = await readMap<{ keep: boolean; kind: string | null; merge: string | null; term: string | null }>(new URL("terms-map.json", dir));
  const media = await readMap<{ medium: string }>(new URL("media.json", dir));
  const facet = await readMap<{ world: string; domain?: string; work?: string }>(new URL("facets.json", dir));
  const works: Work[] = [...W].map(([key, e]) => ({
    key, kind: e.kind, medium: media[key]?.medium ?? e.kind, title: top(e.titles), author: top(e.authors) || null, by: (["film", "tv", "game"].includes(e.kind) ? creators[key]?.by : null) ?? (top(e.authors) || creators[key]?.by || null), year: +top(e.years) || creators[key]?.year || null, period: top(e.periods),
    recommended: e.hits.some((h) => h.stance === "recommends"), hits: e.hits,
  }));
  const fixes = await readMap<Partial<Pick<Work, "year" | "medium" | "period" | "title" | "by">>>(new URL("works-fix.json", dir));
  for (const w of works) Object.assign(w, fixes[w.key]);
  const merged = await readMap<string>(new URL("works-merge.json", dir));
  for (const [from, to] of Object.entries(merged)) {
    const a = works.findIndex((w) => w.key === from), b = works.find((w) => w.key === to);
    if (a < 0 || !b) continue;
    b.hits.push(...works[a].hits);
    b.recommended ||= works[a].recommended;
    b.year ??= works[a].year;
    (b.was ??= []).push(works[a].title);
    works.splice(a, 1);
  }
  const online = new Map<string, Work>();
  for (const w of [...works]) {
    if (!["blog", "podcast", "video", "website"].includes(w.medium)) continue;
    const k = w.medium + "|" + titleKey(w.title.split(/[,(]/)[0], false).replace(/ (newsletter|podcast|blog|channel|issue|video|episode)\b.*$/, "");
    const to = online.get(k);
    if (!to) { online.set(k, w); continue; }
    const [big, small] = postCount(to) >= postCount(w) ? [to, w] : [w, to];
    big.hits.push(...small.hits);
    big.title = big.title.split(/[,(]/)[0].replace(/ (newsletter|issue)\b.*$/i, "").trim();
    if (big.by !== small.by) big.by = null;
    if (big.year !== small.year) big.year = null;
    big.recommended ||= small.recommended;
    works.splice(works.indexOf(small), 1);
    online.set(k, big);
  }
  const kept = [...N].filter(([, e]) => e.type === "pet" || postCount(e) >= 3 || e.hits.some((h) => h.depth === "discussed"));
  const nameBy = new Map<string, Name>(kept.map(([key, e]) => {
    const m = nameMap[key];
    return [key, { key, type: e.type, cat: m?.cat ?? fallbackCat[e.type] ?? "other", sub: m?.sub ?? null, name: m?.name ?? top(e.names), desc: m?.desc ?? top(e.descs), work: m?.work ?? (top(e.works) || null), period: top(e.periods), forms: [...e.names.keys()], hits: [...e.hits] }];
  }));
  for (const [key, m] of Object.entries(nameMap)) {
    const from = nameBy.get(key);
    if (!from) continue;
    if (m.drop) { nameBy.delete(key); continue; }
    const to = m.merge && m.merge !== key ? nameBy.get(m.merge) : null;
    if (to) { to.hits.push(...from.hits); to.forms.push(...from.forms); (to.was ??= []).push([from.name, from.cat], ...(from.was ?? [])); nameBy.delete(key); }
  }
  const cat = (re: RegExp) => [...nameBy.values()].find((n) => n.cat === "cat" && re.test(n.name));
  const ollie = cat(/^ollie/i), percy = cat(/^percy/i);
  for (const [re, to] of [[/academicats/i, [ollie, percy]], [/unnamed/i, [percy]]] as const) {
    const from = cat(re);
    if (from && to.every(Boolean)) { for (const t of to) t!.hits.push(...from.hits); nameBy.delete(from.key); }
  }
  const names = [...nameBy.values()];
  for (const n of names) n.world = facet["n|" + n.key]?.world ?? "general";
  const termBy = new Map<string, Term>([...T].map(([key, e]) => {
    const m = termMap[key];
    return [key, { key, world: facet["t|" + key]?.world ?? "general", domain: facet["t|" + key]?.domain ?? "scholarship", work: facet["t|" + key]?.work, term: m?.term ?? top(e.terms), lang: top(e.langs), gloss: top(e.glosses), kind: m?.kind ?? (e.coined ? "coined" : top(e.langs) && top(e.langs) !== "English" ? "foreign" : "technical"), forms: [...e.terms.keys()], hits: e.hits }];
  }));
  for (const [key, m] of Object.entries(termMap)) {
    const from = termBy.get(key);
    if (!from) continue;
    const to = m.merge && m.merge !== key ? termBy.get(m.merge) : null;
    if (to && termMap[m.merge!]?.keep !== false) { to.hits.push(...from.hits); to.forms.push(...from.forms); }
    if (!m.keep || to) termBy.delete(key);
  }
  const terms = [...termBy.values()];
  const same = (x: string) => x.toLowerCase().replace(/^the /, "").replace(/s$/, "");
  const termOf = new Map(terms.map((t) => [same(t.term), t]));
  for (const n of names) {
    const t = termOf.get(same(n.name));
    if (!t) continue;
    const seen = new Set(t.hits.map((h) => h.post + h.quote));
    for (const h of n.hits) if (!seen.has(h.post + h.quote)) { seen.add(h.post + h.quote); t.hits.push(h); }
    n.hits = t.hits;
    n.desc = t.gloss;
  }
  return { works, names, terms };
}
