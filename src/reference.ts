import { readdir, readFile } from "node:fs/promises";

export type Hit = { post: number; quote: string; ref?: string | null; stance?: string; depth?: string };
export type Work = { kind: string; title: string; author: string | null; year: number | null; period: string; topic: string | null; recommended: boolean; hits: Hit[] };
export type Name = { type: string; name: string; desc: string; work: string | null; period: string; hits: Hit[] };
export type Term = { term: string; lang: string; gloss: string; coined: boolean; hits: Hit[] };

const norm = (s: string | null) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const surname = (a: string | null) => (a ? norm(a.split(/,| and | & |\(/)[0]).split(" ").filter((w) => !/^(eds?|trans|jr)$/.test(w)).at(-1) ?? "" : "");
const titleKey = (t: string, split: boolean) => norm(split ? t.split(/[:(]/)[0] : t).replace(/^(the|a|an|le|la|les|die|der) /, "");
const family = (k: string) => (["book", "article", "document"].includes(k) ? "scholarship" : k);
const top = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
const bump = (m: Map<string, number>, k: string | null | undefined, n = 1) => k && m.set(k, (m.get(k) ?? 0) + n);
const alias: Record<string, string> = { "ollie oliver": "ollie", "oliver": "ollie" };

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
      const k = family(w.kind) + "|" + surname(w.author) + "|" + titleKey(w.title, ["scholarship", "game"].includes(family(w.kind)));
      const e = W.get(k) ?? W.set(k, { titles: new Map(), authors: new Map(), years: new Map(), periods: new Map(), topics: new Map(), kind: w.kind, hits: [] }).get(k)!;
      bump(e.titles, w.title); bump(e.authors, w.author); bump(e.years, w.year ? String(w.year) : null); bump(e.periods, w.period);
      for (const t of w.topics ?? []) bump(e.topics, t);
      e.hits.push({ post: j.post, quote: w.quote, ref: w.ref, stance: w.stance });
    }
    for (const n of j.names) {
      const fic = ["character", "fictional-people"].includes(n.type);
      const base = norm(n.name).replace(/^the /, "");
      const k = (fic ? "fic" : n.type) + "|" + (alias[base] ?? base);
      const e = N.get(k) ?? N.set(k, { names: new Map(), descs: new Map(), works: new Map(), periods: new Map(), type: n.type, hits: [] }).get(k)!;
      bump(e.names, n.name); bump(e.descs, n.desc); bump(e.works, n.work); bump(e.periods, n.period);
      e.hits.push({ post: j.post, quote: n.quote, depth: n.depth });
    }
    for (const t of j.terms) {
      const k = norm(t.term);
      const e = T.get(k) ?? T.set(k, { terms: new Map(), glosses: new Map(), langs: new Map(), coined: false, hits: [] }).get(k)!;
      bump(e.terms, t.term); bump(e.glosses, t.gloss); bump(e.langs, t.lang);
      e.coined ||= !!t.coined;
      e.hits.push({ post: j.post, quote: t.quote });
    }
  }
  const works: Work[] = [...W.values()].map((e) => ({
    kind: e.kind, title: top(e.titles), author: top(e.authors) || null, year: +top(e.years) || null, period: top(e.periods), topic: top(e.topics) || null,
    recommended: e.hits.some((h) => h.stance === "recommends"), hits: e.hits,
  }));
  const names: Name[] = [...N.values()]
    .filter((e) => e.type === "pet" || postCount(e) >= 3 || e.hits.some((h) => h.depth === "discussed"))
    .map((e) => ({ type: e.type, name: top(e.names), desc: top(e.descs), work: top(e.works) || null, period: top(e.periods), hits: e.hits }));
  const terms: Term[] = [...T.values()].map((e) => ({ term: top(e.terms), lang: top(e.langs), gloss: top(e.glosses), coined: e.coined, hits: e.hits }));
  return { works, names, terms };
}
