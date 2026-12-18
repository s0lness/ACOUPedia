import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, jumpLink, norm, slugify, type Concept, type Mention, type Post } from "./corpus";
import { namesOf, type Authors } from "./authors";
import { buildEntities, domainLabel, eraLabel, fictionLabel, militaryLabel, medievalLabel, periodLabel, regionLabel, roleLabel, rolePlural, scholars, worldLabel, type Entity } from "./entities";
import { loadReference, postCount, type Hit } from "./reference";

const root = new URL("../", import.meta.url);
const read = async (path: string) => readFile(new URL(path, root), "utf8");
const concepts: Concept[] = JSON.parse(await read("concepts.json"));
const titles = new Map(concepts.map((c) => [c.slug, c.title]));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const problems: string[] = [];
const cssVersion = Bun.hash(await read("src/wiki.css")).toString(36);
const bret = '<a href="https://bsky.app/profile/bretdevereaux.bsky.social">Bret Devereaux</a>';
const blog = '<a href="https://acoup.blog/">A Collection of Unmitigated Pedantry</a>';
const linkBret = (html: string) => html.replace(/Bret Devereaux/g, bret);
const ref = await loadReference(new URL("extract/", root));
const naturalized = new Set(["hoplite", "catholic", "cohort", "centurion", "maniple", "liturgy", "trireme", "diadem", "codex", "onager", "ballista", "polemarch", "acropolis", "agora", "satrap", "blitzkrieg", "metics", "archons", "augur", "auspices", "demiurge", "ratio", "comes", "rupture", "conjunctures", "taxiarch", "hubris", "fait accompli", "de jure", "de facto", "phalanx", "helots", "legion", "consul", "senate", "tribune", "praetor", "quaestor", "dictator", "forum", "plebs", "patrician", "aqueduct", "lictors", "talent", "formula", "principate", "helot", "viking", "hide", "satrapy", "polyreme", "bread and circuses", "aedile", "cartaz system", "aegis", "drachma", "denarius", "aureus", "quincunx", "mina"]);
const isForeign = (t: { kind: string; lang: string; term: string }) => t.kind === "foreign" && t.lang !== "English" && /^[a-zà-ÿ]/.test(t.term) && t.term.length >= 4 && !/[\/,(]/.test(t.term) && !naturalized.has(t.term.toLowerCase());
const foreignWords = [...new Set(ref.terms.filter(isForeign).map((t) => t.term))].sort((x, y) => y.length - x.length);
const foreignRe = new RegExp(`(?<![\\p{L}\\-])(?:${foreignWords.map((w) => `[${w[0]}${w[0].toUpperCase()}]` + esc(w.slice(1)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\-])`, "gu");
const italicize = (html: string) => {
  let skip = 0;
  return html.split(/(<[^>]+>)/).map((s) => {
    if (s.startsWith("<")) { if (/^<(a|em|i|code)\b/.test(s)) skip++; else if (/^<\/(a|em|i|code)>/.test(s)) skip--; return s; }
    return skip ? s : s.replace(foreignRe, "<i>$&</i>");
  }).join("");
};
let noteNo = new Map<number, number>();
let citeSeen = new Map<number, number>();

function inline(text: string, slug: string, mentions: Map<number, Mention>): string {
  return linkBret(esc(text))
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<b><em>$1</em></b>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[\[([a-z-]+)\]\]/g, (_, s) => {
      if (!titles.has(s)) problems.push(`${slug}: unknown page [[${s}]]`);
      return `<a href="${s}.html">${esc(titles.get(s) ?? s)}</a>`;
    })
    .replace(/\s+(?=\{\{\d+\}\})/g, "").replace(/(?:\{\{\d+\}\})+/g, (group) =>
      [...group.matchAll(/\{\{(\d+)\}\}/g)]
        .map(([, n]) => {
          const m = mentions.get(+n);
          if (!m) {
            problems.push(`${slug}: unknown citation {{${n}}}`);
            return "";
          }
          const k = noteNo.get(+n);
          const j = k ? (citeSeen.get(k) ?? 0) : 0;
          if (k) citeSeen.set(k, j + 1);
          return `<a class=cite${k ? ` id=c${k}${j ? "-" + j : ""}` : ""} href="${esc(m.jump)}" data-s="${esc(m.sentence)}" data-p="${esc(`${m.title.replace(/\s+/g, " ")} · ${m.date.slice(0, 4)}`)}">${noteNo.get(+n) ?? n}</a>`;
        })
        .filter(Boolean)
        .join("<span class=sep>,</span>"),
    );
}

const anchor = (h: string) => h.toLowerCase().replace(/<[^>]+>|\[\[|\]\]|\{\{\d+\}\}/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function render(body: string, slug: string, mentions: Map<number, Mention>): string {
  const out: string[] = [];
  for (const block of body.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n");
    if (lines.every((l) => l.startsWith("- "))) {
      out.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2), slug, mentions)}</li>`).join("")}</ul>`);
    } else if (block.startsWith("## ")) out.push(`<h2 id="${anchor(block.slice(3))}">${inline(block.slice(3), slug, mentions)}</h2>`);
    else if (block.startsWith("> ")) out.push(`<blockquote>${inline(lines.map((l) => l.replace(/^> ?/, "")).join(" "), slug, mentions)}</blockquote>`);
    else out.push(`<p>${inline(lines.join(" "), slug, mentions)}</p>`);
  }
  return italicize(out.join("\n"));
}

const toc = (html: string) => {
  const hs = [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)].map(([, id, h]) => [id, h.replace(/<[^>]+>/g, "")]);
  if (hs.length < 3) return "";
  const items = [...hs, ["see-also", "See also"], ["notes", "Notes"], ["every-mention", "Every mention"]];
  return `<nav class=toc aria-label="On this page"><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>Contents</span><ul hidden>${items.map(([id, h]) => `<li><a href="#${id}">${h}</a></li>`).join("")}</ul></nav>`;
};
const pattern = (c: Concept) => new RegExp(`[\\w’'-]*(?:${c.match})[\\w-]*`, /[A-Z]/.test(c.match.replace(/\\[a-zA-Z]/g, "")) ? "g" : "gi");
const bold = (text: string, re: RegExp) => {
  let out = "", at = 0;
  for (const m of text.matchAll(re)) {
    if (!m[0]) continue;
    out += esc(text.slice(at, m.index)) + `<b>${esc(m[0])}</b>`;
    at = m.index + m[0].length;
  }
  return out + esc(text.slice(at));
};

function allMentions(mentions: Mention[]): string {
  return [...Map.groupBy(mentions, (m) => m.post).values()]
    .sort((a, b) => a[0].date.localeCompare(b[0].date))
    .map((ms) => {
      const [first] = ms;
      return `<div class=post data-post=${first.post}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(first.title.replace(/\s+/g, " "))}</span> <span class=meta>${first.date.slice(0, 4)}${guests[first.post] ? ` · guest post by ${esc(guests[first.post])}` : ""} · ${ms.length}</span> <a class=xl href="${postHref(first.post)}">page ›</a><ul hidden></ul></div>`;
    })
    .join("\n");
}

type Drink = { post: number; title: string; date: string; link: string; sentence: string; jump: string };
const drinks: Drink[] = JSON.parse(await read("drinks.json"));
const drinkSection = () => {
  const [first] = drinks, last = drinks.at(-1)!;
  const month = (d: string) => new Date(d).toLocaleString("en", { month: "long", year: "numeric" });
  const items = drinks.map((d) => `<li><span class=meta>${d.date.slice(0, 4)}</span><span>“${bold(d.sentence, /\([^()]*drink[^()]*\)/gi)}” <a class=go href="${esc(d.jump)}" aria-label="Read in context"></a></span></li>`).join("");
  return `<section class="mentions drinks"><h2 id="the-tally">The tally</h2><p>Played through the whole blog, the game comes to <b>${drinks.length} drinks</b> in ${new Set(drinks.map((d) => d.post)).size} posts, from <a href="${esc(first.link)}" data-id=${first.post}>${esc(first.title.replace(/^Collections: /, ""))}</a> (${month(first.date)}) to ${month(last.date)}. Taken as shots of 4 cl, that is ${(drinks.length * 0.04).toFixed(1)} litres of spirits, about ${(drinks.length * 4 / 70).toFixed(1)} bottles; taken as 33 cl beers, ${Math.round(drinks.length * 0.33)} litres. Not every one is marked: of a glossary of military terms, the blog says “just be drinking for the whole glossary, more or less.”</p><div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>All ${drinks.length} drinks</span><ul hidden>${items}</ul></div></section>`;
};

const nav: [string, [string, string][]][] = [
  ["The blog", [["start.html", "Start here"], ["articles.html", "Posts"], ["timeline.html", "Timeline"], ["bibliography.html", "Bibliography"]]],
  ["Encyclopedia", [["all.html", "All entries"], ["browse.html", "Browse"], ["contribute.html", "Contribute"]]],
];
const glass = `<svg viewBox="0 0 16 16" width=14 height=14 aria-hidden=true><circle cx=6.5 cy=6.5 r=4.5 fill=none stroke=currentColor stroke-width=1.3 /><path d="M10 10l4.5 4.5" stroke=currentColor stroke-width=1.3 stroke-linecap=round /></svg>`;
const searchForm = () => `<form class=search role=search action=all.html><label>${glass}<input name=q type=search placeholder="Search ACOUPedia" aria-label="Search ACOUPedia" autocomplete=off></label><div class=results hidden></div></form><button type=button class=searchx aria-label="Close search"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden=true><path d="M16 10H4M9 5l-5 5 5 5"/></svg></button><button type=button class=searchb aria-label="Search">${glass}</button>`;
let jsVersion = "";
const siteBlurb = "A wiki about A Collection of Unmitigated Pedantry, Bret Devereaux’s history blog.";
const blurb = (main: string) => {
  const own = main.includes("class=hero") ? "" : (main.match(/<p class=summary>([\s\S]*?)<\/p>/)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  return own ? `${own.replace(/[.]$/, "")}. From ACOUPedia, a wiki about the history blog A Collection of Unmitigated Pedantry.` : siteBlurb;
};
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=icon href=favicon.svg type="image/svg+xml">
<title>${esc(title)}</title><meta name=description content="${blurb(main)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${blurb(main)}"><meta property="og:site_name" content=ACOUPedia><meta property="og:type" content=website><meta property="og:image" content="https://acoup.sylve.org/card.png"><meta name="twitter:card" content=summary><link rel=stylesheet href="wiki.css?v=${cssVersion}">
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
<script src="wiki.js?v=${jsVersion}" defer></script>
</head><body><nav class=bar><button type=button class=menub aria-expanded=false aria-controls=drawer aria-label=Menu><svg viewBox="0 0 20 20" width=20 height=20 aria-hidden=true><path d="M2 4.5h16M2 10h16M2 15.5h16" stroke=currentColor stroke-width=1.6 stroke-linecap=round /></svg></button><a class=brand href=index.html><b>ACOUP</b>edia</a>${searchForm()}<span class=navl>${nav.map(([group, links]) => `<span class=navg><span class=navt tabindex=0${links.some(([href]) => href === here) ? " aria-current=true" : ""}>${group}</span><span class=navm>${links.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}</span></span>`).join("")}</span></nav><div class=scrim></div><aside class=drawer id=drawer aria-label=Menu><a class=brand href=index.html><b>ACOUP</b>edia</a>${nav.map(([group, links]) => `<p class=meta>${group}</p>${links.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}`).join("")}<button type=button class=themerow><span aria-hidden=true>☀️</span>Dark mode<span class=state></span></button></aside><main>${external(main)}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
</body></html>
`;
const refPages = ["bibliography.html", "names.html", "glossary.html"];
const external = (html: string) => html.replace(/<a ([^>]*?)href="(https?:)/g, '<a $1target=_blank rel=noopener href="$2');

await rm(new URL("site/", root), { recursive: true, force: true });
await mkdir(new URL("site/m/", root), { recursive: true });
await mkdir(new URL("site/p/", root), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("site/wiki.css", root));
await copyFile(new URL("src/favicon.svg", root), new URL("site/favicon.svg", root));
await copyFile(new URL("src/card.png", root), new URL("site/card.png", root));

const sections = [
  "Ideas and arguments", "Economy and society",
  "Kinds of army", "Troops and weapons", "Fortifications, fleets and firepower", "Later wars",
  "Rome", "Greece and the Hellenistic world", "Other peoples and places",
  "Ancient and classic authors", "Fiction and games",
];
for (const c of concepts) if (!sections.includes(c.group)) problems.push(`${c.slug}: group "${c.group}" is not in sections`);

const posts: Post[] = (
  await Promise.all((await readdir(new URL("posts/", root))).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await read(`posts/${f}`))))
).sort((a: Post, b: Post) => a.date.localeCompare(b.date));
const years = [...new Set(posts.map((p) => p.date.slice(0, 4)))];

const postById = new Map(posts.map((p) => [p.id, p]));
type Built = Concept & { summary: string; body: string; mentionList: Mention[]; mentionAll: Mention[]; postIds: Set<number>; posts: number; since: string; links: Set<string> };
const built: Built[] = [];
for (const c of concepts) {
  let page: string;
  try {
    page = await read(`pages/${c.slug}.md`);
  } catch {
    problems.push(`${c.slug}: no page yet`);
    continue;
  }
  const mentionAll: Mention[] = JSON.parse(await read(`mentions/${c.slug}.json`));
  const cited = new Set([...page.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => +n));
  const only = c.only ? new RegExp(c.only) : null, skip = c.skip ? new RegExp(c.skip) : null;
  const mentionList = mentionAll.filter((m) => cited.has(m.n) || ((!only || only.test(postById.get(m.post)?.paragraphs[m.para] ?? "")) && !skip?.test(m.sentence)));
  const [, summary = "", body = page] = page.match(/^---\nsummary: (.*)\n---\n([\s\S]*)$/) ?? [];
  const postIds = new Set(mentionList.map((m) => m.post));
  const links = new Set([...body.matchAll(/\[\[([a-z-]+)\]\]/g)].map(([, s]) => s));
  built.push({ ...c, summary, body, mentionList, mentionAll, postIds, posts: postIds.size, since: mentionList.map((m) => m.date).sort()[0] ?? "", links });
}

const overlap = (a: Built, b: Built) => [...a.postIds].filter((id) => b.postIds.has(id)).length / Math.sqrt(a.posts * b.posts || 1);

const series = Map.groupBy(
  posts.filter((p) => /,? Part [IVXL\d]+/i.test(p.title)).sort((a, b) => a.date.localeCompare(b.date)),
  (p) => p.title.replace(/^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i, "").split(/,? Part [IVXL\d]+/i)[0].replace(/\s+/g, " ").trim().replace(/[?:,.]+$/, ""),
);
for (const p of posts) {
  if (/,? Part [IVXL\d]+/i.test(p.title)) continue;
  const t = p.title.replace(/^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i, "").replace(/\s+/g, " ");
  const name = [...series.keys()].find((n) => series.get(n)!.length > 1 && new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[,:.] `).test(t));
  if (name) series.get(name)!.push(p), series.get(name)!.sort((x, y) => x.date.localeCompare(y.date));
}
const seriesList = [...series].filter(([, ps]) => ps.length > 1);
const seriesId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const seriesOf = new Map(seriesList.flatMap(([name, ps]) => ps.map((p) => [p.id, name] as const)));
const plain = (t: string) => t.replace(/\s+/g, " ").replace(/^(Collections?|Fireside|New Acquisitions|Miscellanea|Referenda ad Senatum):\s*/i, "");
const part = (t: string, name: string) => t.match(/Part ([IVXL]+[a-z]?|\d+)/i)?.[1] ?? plain(t).slice(name.length).replace(/^[,:.]\s*/, "").split(":")[0];
const mainLine = (ids: number[]) => {
  const named = [...new Set(ids.map((id) => seriesOf.get(id)).filter(Boolean))] as string[];
  const lone = ids.filter((id) => !seriesOf.has(id)).map((id) => postById.get(id)!);
  const bits = [
    ...named.map((name) => {
      const ps = series.get(name)!, main = ps.filter((p) => ids.includes(p.id));
      return `the series <a href="${serHref(name)}"><em>${esc(name)}</em></a>${main.length < ps.length ? ` (${main.map((p) => `<a href="${postHref(p.id)}">${esc(part(p.title, name))}</a>`).join(", ")})` : ""}`;
    }),
    ...lone.map((p) => `<a href="${postHref(p.id)}"><em>${esc(plain(p.title))}</em></a> (${p.date.slice(0, 4)})`),
  ];
  if (!bits.length) return "";
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits.at(-1)}` : bits[0];
  return `<p class=lead>Major occurrences: ${list}.</p>`;
};

const seriesSummary: Record<string, string> = JSON.parse(await read("series.json"));
const excerpt = (p: Post) => {
  const t = (p.paragraphs.find((x) => x.length > 160) ?? p.paragraphs[0] ?? "").replace(/\s+/g, " ").trim();
  return t.length > 340 ? t.slice(0, t.lastIndexOf(" ", 330)) + "…" : t;
};
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const mediumLabel: Record<string, string> = { book: "Book", article: "Article", blog: "Blog", podcast: "Podcast", video: "Video", website: "Website", ancient: "Ancient or medieval source", document: "Official document", speech: "Speech or letter", art: "Music or visual work", fiction: "Novel", film: "Film", tv: "TV series", game: "Game" };
const authors: Authors = JSON.parse(await read("extract/authors.json"));
const periodWorld: Record<string, string> = { prehistory: "other", "near-east": "other", greece: "greek", hellenistic: "greek", "roman-republic": "roman", "roman-empire": "roman", "late-antiquity": "roman", medieval: "medieval", "early-modern": "modern", "19th-century": "modern", "world-wars": "modern", contemporary: "modern", transhistorical: "general", fiction: "fiction" };
const modernPeriods: Record<string, string> = JSON.parse(await read("extract/modern-periods.json"));
const yearEra = (y: number) => (y >= 1991 ? "today" : y >= 1946 ? "cold-war" : y >= 1939 ? "ww2" : y >= 1919 ? "interwar" : y >= 1914 ? "ww1" : y >= 1800 ? "19th-century" : "early-modern");
const listed = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : (l[0] ?? ""));
const W = buildEntities({
  authors,
  placeOf: (w) => {
    const world = periodWorld[w.period];
    if (world && world !== "fiction") return [world, world === "modern" ? (modernPeriods[w.key] ?? (eraLabel[w.period] ? w.period : "")) : periodLabel[w.period] ? w.period : ""];
    return w.year && w.year >= 1500 ? ["modern", yearEra(w.year)] : undefined;
  },
  articles: built, names: ref.names, terms: ref.terms, works: ref.works, posts, series: seriesList, isForeign,
  aliases: JSON.parse(await read("aliases.json")), warn: (problem) => problems.push(problem),
  workGloss: (w) => `${mediumLabel[w.medium] ?? "Work"}${w.by ? ` by ${listed(namesOf(w.by, authors))}` : ""}${w.year ? `, ${w.year < 0 ? `${-w.year} BC` : w.year}` : ""}.`,
  seriesGloss: (name) => seriesSummary[name] ?? "",
  postTitle: (p) => plain(p.title),
  postGloss: excerpt,
});
const glosses: Record<string, string> = JSON.parse(await read("glosses.json"));
for (const e of W.all) if (!e.article && !e.post) e.gloss = (glosses[e.slug] ?? e.gloss).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
for (const slug of Object.keys(glosses)) if (!W.all.some((e) => e.slug === slug)) console.log(`  glosses.json: no page "${slug}"`);
for (const e of W.all) if (e.kind === "other") console.log(`  ${e.slug}: no kind, set "cat" in extract/names-map.json`);
const ofArticle = new Map(W.all.filter((e) => e.article).map((e) => [e.article!.slug, e]));
const ofPost = new Map(W.all.filter((e) => e.post).map((e) => [e.post!.id, e]));
const ofSeries = new Map(W.all.filter((e) => e.parts).map((e) => [e.title, e]));
const ofWork = new Map(W.all.filter((e) => e.work).map((e) => [e.work!, e]));
const byTitle = new Map<string, Entity>(), workByTitle = new Map<string, Entity>();
for (const e of W.all.toSorted((a, b) => b.posts.size - a.posts.size)) {
  const map = e.work ? workByTitle : e.post || e.parts ? null : byTitle;
  if (map && !map.has(slugify(e.title))) map.set(slugify(e.title), e);
}
const serHref = (name: string) => `${ofSeries.get(name)!.slug}.html`;
const postHref = (id: number) => `${ofPost.get(id)!.slug}.html`;
const tname = (e: Entity) => (e.italic || e.work ? `<i>${esc(e.title)}</i>` : e.parts ? `<em>${esc(e.title)}</em>` : esc(e.title));
const link = (e: Entity) => `<a href="${e.slug}.html">${tname(e)}</a>`;
const block = (label: string, es: Entity[], id = "") => (es.length ? `<h2${id ? ` id=${id}` : ""}>${label}</h2><p class=links>${es.map(link).join(" · ")}</p>` : "");

const kindLabel: Record<string, string> = { topic: "Topic", figure: "Person", author: "Author, artist or scholar", state: "People or state", place: "Place", institution: "Institution", event: "War or event", myth: "Myth or literary figure", thing: "Weapon, vehicle or ship", fiction: "Fiction", cat: "Cat", other: "Name", term: "Term", work: "Work", series: "Series", post: "Post" };
const clip = (t: string) => (t.length > 110 ? t.slice(0, t.lastIndexOf(" ", 105)) + "…" : t);
const workGroup: Record<string, string> = { book: "book", ancient: "ancient", article: "article", game: "game", film: "screen", tv: "screen", fiction: "novel", blog: "blog", podcast: "podcast", video: "video", website: "website", speech: "speech", art: "art" };
const wikipedia: Record<string, string> = JSON.parse(await read("wikipedia.json"));
const langSuffix = "-language terms";
const langLists = W.lists.filter((l) => l.title.endsWith(langSuffix)).sort((a, b) => b.members.length - a.members.length);
const langOf = (e: Entity) => { const l = e.lists.find((x) => x.title.endsWith(langSuffix)); return l ? slugify(l.title.slice(0, -langSuffix.length)) : e.origin === "foreign" && e.lang && e.lang !== "English" ? "foreign" : ""; };
const subKind = (e: Entity) => e.kind === "term" ? (e.origin === "coined" ? "coined" : langOf(e)) : e.work ? (workGroup[e.work.medium] ?? "document") : (e.role ?? "");
const images: Record<string, { src: string; w: number; h: number; post: number }> = JSON.parse(await readFile(new URL("images.json", root), "utf8"));
const portrait = (e: Entity) => {
  const i = images[e.slug];
  return i ? `<figure class=portrait><img src="${esc(i.src)}" width=${i.w} height=${i.h} alt="${esc(e.title)}" loading=lazy><figcaption class=meta>Photo by ${bret}, from <a href=${postHref(i.post)}>${esc(plain(postById.get(i.post)!.title))}</a></figcaption></figure>` : "";
};
const workSubjects: Record<string, string[]> = JSON.parse(await read("extract/work-subjects.json"));
const regions: Record<string, string> = JSON.parse(await read("extract/ancient-regions.json"));
for (const [k, v] of Object.entries(regions)) if (!regionLabel[v] || !W.all.some((e) => e.slug === k)) problems.push(`extract/ancient-regions.json: "${k}": "${v}" matches nothing`);
const commonest = (l: (string | undefined)[]) => [...Map.groupBy(l.filter((x) => !!x), (x) => x)].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "";
const medieval: Record<string, string> = JSON.parse(await read("extract/medieval-periods.json"));
for (const [k, v] of Object.entries(medieval)) if (!medievalLabel[v] || !W.all.some((e) => e.slug === k)) problems.push(`extract/medieval-periods.json: "${k}": "${v}" matches nothing`);
const placed: Record<string, Record<string, string>> = { other: regions, medieval };
const subLabel: Record<string, string> = { ...eraLabel, ...periodLabel, ...regionLabel, ...medievalLabel };
const eraOf = (e: Entity): string => {
  const by = placed[(e.work ? periodWorld[e.work.period] : e.world) ?? ""];
  if (by) return by[e.slug] ?? commonest((e.cited ?? []).map((c) => by[c.slug]));
  if (e.work) return modernPeriods[e.slug] ?? modernPeriods[e.work.key] ?? (subLabel[e.work.period] ? e.work.period : "");
  if (e.world === "modern") return modernPeriods[e.slug] ?? e.era ?? "";
  const p = e.period ?? e.era ?? "";
  return periodLabel[p] && periodWorld[p] === e.world ? p : "";
};
{
  const known = new Set(W.all.flatMap((e) => (e.work ? [e.work.key, e.slug] : [e.slug])));
  for (const [k, v] of Object.entries(modernPeriods)) if (!known.has(k) || !eraLabel[v]) problems.push(`extract/modern-periods.json: "${k}": "${v}" matches nothing`);
}
const domains: Record<string, string> = JSON.parse(await read("extract/domains.json"));
for (const [k, v] of Object.entries(domains)) if (!domainLabel[v] || !W.all.some((e) => e.slug === k)) problems.push(`extract/domains.json: "${k}": "${v}" matches nothing`);
const domainsOf = (e: Entity) => (e.work ? (workSubjects[e.work.key] ?? []) : e.domain || domains[e.slug] ? [e.domain ?? domains[e.slug]] : []);
const militaryFields: Record<string, string> = JSON.parse(await read("extract/military-fields.json"));
{
  const bySlug = new Map(W.all.map((e) => [e.slug, e]));
  for (const [k, v] of Object.entries(militaryFields)) if (!militaryLabel[v] || !bySlug.has(k) || !domainsOf(bySlug.get(k)!).includes("military")) problems.push(`extract/military-fields.json: "${k}": "${v}" matches no military entry`);
}
const fieldOf = (e: Entity, d: string) => (d === "military" ? (militaryFields[e.slug] ?? "") : "");
const indexJson = JSON.stringify(W.all.map((e) => [e.slug, e.title, e.kind, e.post ? "" : clip(e.gloss), e.posts.size, e.work ? (periodWorld[e.work.period] ?? "") : (e.world ?? ""), domainsOf(e).flatMap((d) => (fieldOf(e, d) ? [d, `${d}:${fieldOf(e, d)}`] : [d])).join(" "), (e.article ? 1 : 0) | (e.italic ? 2 : 0), [...new Set([...e.aka, ...e.forms])].filter((f) => f !== e.title).slice(0, 8), subKind(e), e.universe ?? eraOf(e)]));
const cardMeta = (e: Entity) => (e.post || e.parts ? kindLabel[e.kind] : `${e.article ? "Article" : e.role ? roleLabel[e.role] : kindLabel[e.kind]} · ${plural(e.posts.size, "post")}`);
const shards = [...Map.groupBy(W.all, (e) => e.slug[0])].map(([key, es]) => [key, JSON.stringify(Object.fromEntries(es.map((e) => [e.slug, [e.title, e.gloss, cardMeta(e)]])))] as const);
for (const [key, json] of shards) await writeFile(new URL(`site/p/${key}.json`, root), json);
await writeFile(new URL("site/index.json", root), indexJson);
const bundle = await Bun.build({ entrypoints: [Bun.fileURLToPath(new URL("src/client/main.ts", root))], minify: true, format: "iife" });
const js = await bundle.outputs[0].text();
await writeFile(new URL("site/wiki.js", root), js);
jsVersion = Bun.hash(js + indexJson + shards.join()).toString(36);

const LF = "<!--linked-from-->";
const pending: [Entity, string][] = [];
const linkedFrom = new Map<Entity, Set<Entity>>();
const backlink = (to: Entity, from: Entity) => (linkedFrom.get(to) ?? linkedFrom.set(to, new Set()).get(to)!).add(from);
const linkify = (html: string, self: Entity, seen: Set<Entity>) => {
  let skip = 0;
  return html.split(/(<[^>]+>)/).map((s) => {
    if (s.startsWith("<")) { if (/^<(a|h2)\b/.test(s)) skip++; else if (/^<\/(a|h2)>/.test(s)) skip--; return s; }
    if (skip) return s;
    let out = "", at = 0;
    for (const m of W.find(s)) {
      if (m.e === self || seen.has(m.e)) continue;
      seen.add(m.e);
      backlink(m.e, self);
      out += s.slice(at, m.at) + `<a href="${m.e.slug}.html">${s.slice(m.at, m.at + m.len)}</a>`;
      at = m.at + m.len;
    }
    return out + s.slice(at);
  }).join("");
};
const span = (e: Entity) => {
  const ys = [...e.posts].map((id) => postById.get(id)?.date.slice(0, 4)).filter(Boolean).sort();
  return ys.length ? (ys[0] === ys.at(-1) ? ys[0] : `${ys[0]}–${ys.at(-1)}`) : "";
};
const hue: Record<string, string> = { topic: "topic", figure: "person", author: "person", state: "place", place: "place", institution: "place", event: "event", myth: "fiction", thing: "thing", fiction: "fiction", term: "term", work: "work" };
const facts = (e: Entity) => [
  `<a class=tag href="all.html?kind=${e.kind}${subKind(e) ? `:${subKind(e)}` : ""}"><span class="k k-${hue[e.kind] ?? "none"}">${e.kind === "term" ? (e.origin === "coined" ? "Term coined by Devereaux" : e.lang && e.lang !== "English" ? `${esc(e.lang)} term` : "Term") : e.work ? (mediumLabel[e.work.medium] ?? "Work")   : e.role ? roleLabel[e.role] : kindLabel[e.kind]}</span></a>`,
  e.universe && fictionLabel[e.kind] && `<a class=tag href="all.html?world=fiction"><span class="k k-fiction">Fictional</span></a>`,
  e.universe && `<a class=tag href="all.html?world=fiction:${e.universe}">${esc(e.universe === "other" && e.from ? e.from : W.universes[e.universe])}</a>`,
  !scholars.has(e.role ?? "") && e.world !== "fiction" && worldLabel[e.world ?? ""] && `<a class=tag href="all.html?world=${e.world}${eraOf(e) && `:${eraOf(e)}`}"><span class="w w-${e.world}">${subLabel[eraOf(e)] ?? worldLabel[e.world!]}</span></a>`,
  ...domainsOf(e).filter((d) => domainLabel[d]).map((d) => `<a class=tag href="all.html?domain=${d}${fieldOf(e, d) && `:${fieldOf(e, d)}`}">${militaryLabel[fieldOf(e, d)] ?? domainLabel[d]}</a>`),
  e.work?.recommended && "recommended",
  `<a href="#${e.article ? "every-mention" : "in-the-posts"}">${plural(e.posts.size, "post")}</a>`,
  (["figure", "author", "state", "place", "institution", "event", "myth", "thing"].includes(e.kind) || (e.kind === "term" && e.origin === "foreign")) && wikipedia[e.slug] && `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(wikipedia[e.slug].replace(/ /g, "_"))}">Wikipedia</a>`,
].filter(Boolean).join(" · ");
const also = (e: Entity) => {
  const key = (t: string) => slugify(t).replace(/^the-/, "").replace(/s$/, "");
  const seen = new Set([key(e.title)]);
  const names = [...e.aka, ...e.forms.filter((f) => !/ and | vs\.? |\//.test(f))].filter((f) => !seen.has(key(f)) && !!seen.add(key(f))).slice(0, 6);
  const twins = e.twins.map((o) => `${link(o)} (${o.work ? (mediumLabel[o.work.medium] ?? "work").toLowerCase() : kindLabel[o.kind].toLowerCase()})`);
  return (names.length ? `<p class="meta aka">Also: ${names.map(esc).join(", ")}</p>` : "") + (twins.length ? `<p class="meta aka">Other pages with this name: ${twins.join(", ")}</p>` : "");
};
for (const c of built) {
  const mentions = new Map(c.mentionAll.map((m) => [m.n, m]));
  const [text, mainBlock = ""] = c.body.split(/\n## Main posts\s*\n/);
  const mainIds = [...new Set([...mainBlock.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => mentions.get(+n)?.post).filter((x): x is number => x != null))];
  if (!mainBlock) problems.push(`${c.slug}: no Main posts`);
  const ent = ofArticle.get(c.slug)!;
  const seeAlso = ent.related.filter((o) => !(o.article && c.links.has(o.article.slug)));
  const re = pattern(c);
  const used = [...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => +n))].map((n) => mentions.get(n)).filter((m): m is Mention => !!m);
  noteNo = new Map(used.map((m, i) => [m.n, i + 1]));
  citeSeen = new Map();
  const notes = used.length ? `<h2 id=notes>Notes</h2><ol class=notes>${used.map((m, i) => `<li id=n${i + 1}><a class=back href=#c${i + 1}>${i + 1}</a><span>${bold(m.sentence, re)} <a class=src href="${esc(m.jump)}">${esc(m.title.replace(/\s+/g, " "))}, ${m.date.slice(0, 4)}</a></span></li>`).join("")}</ol>` : "";
  const seen = new Set<Entity>();
  for (const s of c.links) { const o = ofArticle.get(s); if (o) { seen.add(o); backlink(o, ent); } }
  const body = linkify(render(text, c.slug, mentions), ent, seen);
  await writeFile(new URL(`site/m/${c.slug}.json`, root), JSON.stringify(Object.fromEntries([...Map.groupBy(c.mentionList, (m) => m.post)].map(([id, ms]) => [id, ms.map((m) => [m.n, m.sentence, m.jump])]))));
  pending.push([ent, shell(
      c.title,
      `<h1>${tname(ent)}</h1>${also(ent)}<p class="meta facts">${facts(ent)}</p><p class=summary>${linkBret(esc(c.summary))}</p>${mainLine(mainIds)}${toc(body + (c.slug === "clausewitz-drinking-game" ? drinkSection() : ""))}<article data-re="${esc(pattern(c).source)}" data-fl=${pattern(c).flags}>${body}</article>${c.slug === "clausewitz-drinking-game" ? drinkSection() : ""}
<section class=related>${block("See also", seeAlso, "see-also")}
${LF}${notes}</section>
<section class=mentions data-src="m/${c.slug}.json"><h2 id=every-mention>Every mention</h2>${allMentions(c.mentionList)}</section>`,
    )]);
}
for (const [name] of seriesList) if (!seriesSummary[name]) problems.push(`series.json: no summary for "${name}"`);
const seriesHtml = (list: typeof seriesList) =>
  list
  .map(([name, ps]) => `<li class=serli data-series=${seriesId(name)}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(name)}</span> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span> <a class=xl href="${serHref(name)}">page ›</a>${seriesSummary[name] ? `<p class=sum>${esc(seriesSummary[name])}</p>` : ""}<ul hidden>${ps.map((p) => `<li><a href="${postHref(p.id)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></li>`)
  .join("");
const seriesByDate = seriesList.toSorted((a, b) => a[1][0].date.localeCompare(b[1][0].date));

const byGroup = Map.groupBy(built, (c) => c.group);
const contents = sections
  .map((g) => `<section><h2>${esc(g)}</h2><ul>${(byGroup.get(g) ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a></li>`).join("")}</ul></section>`)
  .join("");

const startHere: [series: string, wiki: string, why: string][] = [
  ["The Siege of Gondor", "siege-of-gondor", "The siege of Minas Tirith in Jackson’s film and Tolkien’s book, checked against real sieges. The blog’s first series."],
  ["This. Isn’t. Sparta", "sparta", "The historical Spartan state: helots, the agoge and its military record, compared with the legend."],
  ["The Fremen Mirage", "fremen-mirage", "The idea that hardy, poor peoples beat rich, settled ones, checked against the historical record."],
  ["Bread, How Did They Make It", "subsistence-farming", "How pre-modern farmers grew grain and lived from it."],
  ["Logistics, How Did They Do It", "logistics", "How pre-modern armies were fed and moved."],
  ["Clothing, How Did They Make It", "textiles", "How cloth was made, from fibre to garment, and who did the work."],
  ["The Universal Warrior", "universal-warrior", "Whether warriors of all times and cultures share one experience and ethos."],
  ["How to Roman Republic 101", "roman-constitution", "How the Roman Republic was governed: assemblies, magistrates and the Senate."],
];
for (const [name, slug] of startHere) {
  if (!series.has(name)) problems.push(`start.html: unknown series "${name}"`);
  if (!titles.has(slug)) problems.push(`start.html: unknown page "${slug}"`);
}
await writeFile(
  new URL("site/start.html", root),
  shell(
    "Start here · ACOUPedia",
    `<h1>Start here</h1><p class=summary>A reading order for newcomers to ${bret}’s ${blog}.</p>
<ol class=start-list>${startHere.filter(([name]) => series.has(name)).map(([name, slug, why]) => { const ps = series.get(name)!; return `<li><a class=name href="${serHref(name)}">${esc(name)}</a> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span> <a class=go href="${esc(ps[0].link)}" data-id=${ps[0].id} aria-label="Open part I"></a><p>${esc(why)} <a href="${slug}.html">${esc(titles.get(slug)!)}</a></p></li>`; }).join("")}</ol>`,
    "start.html",
  ),
);
await writeFile(new URL("site/_redirects", root), ["/series /articles?type=series", "/series.html /articles?type=series", "/names /all", "/names.html /all", "/glossary /all?kind=term", "/glossary.html /all?kind=term", "/lists /browse", "/lists.html /browse", ...W.lists.map((l) => `/${l.slug} /${l.href}`)].map((r) => r + " 301\n").join("") + W.redirects.map(([from, to]) => `/${from} /${to.slug} 301\n`).join(""));
const subjectsOf = new Map<number, [Built, number][]>();
for (const c of built) for (const [id, ms] of Map.groupBy(c.mentionList, (m) => m.post)) (subjectsOf.get(id) ?? subjectsOf.set(id, []).get(id)!).push([c, ms.length]);
for (const l of subjectsOf.values()) l.sort((a, b) => b[1] - a[1]);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const typeOf = (p: Post) => guests[p.id] ? "guest" : seriesOf.has(p.id) ? "series" : /^Fireside/i.test(p.title) ? "fireside" : /^(Gap Week|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission|Things You Might)|Hiatus/i.test(p.title.trim()) ? "short" : "essay";
const typeCount = Map.groupBy(posts, typeOf);
const postWorlds = (ids: number[]) => {
  const n = new Map<string, number>();
  for (const id of ids) for (const e of W.inPost.get(id) ?? []) if (e.world && e.world !== "general" && !e.post && !e.parts) n.set(e.world, (n.get(e.world) ?? 0) + 1);
  const total = [...n.values()].reduce((a, b) => a + b, 0);
  return [...n].filter(([, c]) => c >= 3 && c / total >= 0.25).map(([w]) => w);
};
const postWorldLabels: [string, string][] = [["roman", "Roman"], ["greek", "Greek"], ["other", "Other ancient"], ["medieval", "Medieval"], ["modern", "Modern"], ["fiction", "Fiction"]];
const aboutShards = Map.groupBy(W.all.filter((e) => !e.post && !e.parts), (e) => e.slug[0]);
await mkdir(new URL("site/a/", root), { recursive: true });
for (const [key, es] of aboutShards) await writeFile(new URL(`site/a/${key}.json`, root), JSON.stringify(Object.fromEntries(es.map((e) => [e.slug, [...e.posts]]))));
const postItem = (p: Post) => {
  const subj = ["short", "fireside"].includes(typeOf(p)) ? [] : (subjectsOf.get(p.id) ?? []).filter(([, n]) => n >= 3).slice(0, 4);
  return `<li data-type=${typeOf(p)} data-d=${p.date.slice(0, 10)} data-y=${p.date.slice(0, 4)} data-k="${esc(norm(tkey(p)))}" data-g="${esc(subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other")}" data-w="${postWorlds([p.id]).join(" ")}"><a href="${postHref(p.id)}" data-id=${p.id}>${esc(p.title.replace(/\s+/g, " "))}</a> <span class=meta>${day(p.date)}</span>${subj.length ? `<p>${subj.map(([c]) => `<a href="${c.slug}.html">${esc(c.title)}</a>`).join(" · ")}</p>` : ""}</li>`;
};
const tkey = (p: Post) => plain(p.title).replace(/^\W+/, "");
const serTopic = (ps: Post[]) => { const c = new Map<string, number>(); for (const p of ps) { const g = subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other"; c.set(g, (c.get(g) ?? 0) + 1); } return [...c].sort((x, y) => y[1] - x[1])[0][0]; };
const serItems = seriesByDate.toReversed().map(([name, ps]) => seriesHtml([[name, ps]]).replace("<li class=serli ", `<li class=serli data-type=series data-d=${ps[0].date.slice(0, 10)} data-y=${ps[0].date.slice(0, 4)} data-k="${esc(norm(name.replace(/^\W+/, "")))}" data-g="${esc(serTopic(ps))}" data-w="${postWorlds(ps.map((p) => p.id)).join(" ")}" data-ids="${ps.map((p) => p.id).join(" ")}" `)).join("");
const artTypes = [["essay", "Essays"], ["series", "Series"], ["fireside", "Fireside"], ["short", "Short"], ["guest", "Guest"]] as const;
const artCfg = { topics: [...sections, "Other"] };
const artFilters = `<aside class=filters aria-label=Filters><div class=fdim><span class=fl>Group by</span><div class="fopts rgroup"><button type=button data-group="" aria-pressed=false>None</button><button type=button data-group=y aria-pressed=true class=active>Year</button><button type=button data-group=g aria-pressed=false>Topic</button></div></div><div class=fhd><b>Filters</b><button type=button class=fclear hidden>Clear all</button></div><div class=fdim><span class=fl>Type</span><div class=fopts>${[["all", "All"], ...artTypes].map(([k, l], i) => `<button type=button data-d=t data-v=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${k === "all" ? posts.length : k === "series" ? seriesList.length : typeCount.get(k)?.length ?? 0}</span></button>`).join("")}</div></div><div class=fdim><span class=fl>Setting</span><div class=fopts>${[["all", "All"], ...postWorldLabels].map(([k, l], i) => `<button type=button data-d=w data-v=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${k === "all" ? posts.length : posts.filter((p) => postWorlds([p.id]).includes(k)).length}</span></button>`).join("")}</div></div><div class="fdim aboutbox"><span class=fl>About</span><select class=about aria-label="Posts about a subject"><option value="">Any subject</option>${sections.map((g) => `<optgroup label="${esc(g)}">${built.filter((c) => c.group === g).toSorted((a, b) => a.title.localeCompare(b.title)).map((c) => `<option value=${c.slug}>${esc(c.title)}</option>`).join("")}</optgroup>`).join("")}</select></div></aside>`;
const artDefault = years.toReversed().map((y) => `<h2>${y}</h2><ul class=plist>${posts.filter((p) => p.date.startsWith(y)).toReversed().map(postItem).join("")}</ul>`).join("");
const artClient = String.raw`const L=document.querySelector('.artlist'),q=document.querySelector('.psearch'),ft=document.querySelector('.ftoggle'),clear=document.querySelector('.fclear'),box=document.querySelector('.filters');const P=[...L.querySelectorAll('.plist > li')],S=[...document.querySelectorAll('.serpool > li')];let sort='new',group='y',type='all',world='all',about=null;const nr=t=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();const txt=e=>e._s??=nr(e.querySelector('a, .voir').textContent);const cmp={new:(a,b)=>b.dataset.d.localeCompare(a.dataset.d),old:(a,b)=>a.dataset.d.localeCompare(b.dataset.d),az:(a,b)=>a.dataset.k.localeCompare(b.dataset.k)};const render=()=>{const w=nr(q.value).split(' ').filter(Boolean);const byType=v=>v==='series'?S:P.filter(e=>v==='all'||e.dataset.type===v),inW=(e,v)=>v==='all'||e.dataset.w.split(' ').includes(v),ids=e=>e._i??=e.dataset.ids?e.dataset.ids.split(' '):[e.querySelector('a[data-id]').dataset.id],base=e=>w.every(x=>txt(e).includes(x))&&(!about||ids(e).some(i=>about.has(i)));for(const b of box.querySelectorAll('button[data-d]')){const v=b.dataset.v;b.querySelector('.n').textContent=(b.dataset.d==='t'?byType(v).filter(e=>inW(e,world)):byType(type).filter(e=>inW(e,v))).filter(base).length}const keep=byType(type).filter(e=>inW(e,world)&&base(e)).sort(cmp[sort]);const act=(type!=='all')+(world!=='all')+!!about;clear.hidden=!act;ft.lastChild.textContent=' Filters'+(act?' ('+act+')':'');const out=[];const ul=es=>{const u=document.createElement('ul');u.className='plist';u.append(...es);return u};const h2=t=>{const h=document.createElement('h2');h.textContent=t;return h};if(group){const g=Map.groupBy(keep,e=>e.dataset[group]);const ks=group==='g'?C.topics.filter(k=>g.has(k)):[...g.keys()].sort((a,b)=>sort==='old'?a.localeCompare(b):b.localeCompare(a));for(const k of ks)out.push(h2(k),ul(g.get(k)))}else if(keep.length)out.push(ul(keep));if(!keep.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.push(p)}L.replaceChildren(...out)};const pick=(sel,attr,v)=>{for(const b of document.querySelectorAll(sel)){const on=b.dataset[attr]===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};const setType=v=>{type=v;pick('.filters button[data-d=t]','v',v)},setWorld=v=>{world=v;pick('.filters button[data-d=w]','v',v)};document.addEventListener('about',e=>{about=e.detail&&new Set(e.detail.map(String));render()});box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.d==='t'){setType(b.dataset.v)}else if(b.dataset.d==='w'){setWorld(b.dataset.v)}else if(b.parentElement?.classList.contains('rgroup')){group=b.dataset.group;pick('.rgroup button','group',group)}else return;render()});clear.addEventListener('click',()=>{setType('all');setWorld('all');document.dispatchEvent(new CustomEvent('about-clear'));render()});document.querySelector('.rsort').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;sort=b.dataset.sort;pick('.rsort button','sort',sort);render()});ft.addEventListener('click',()=>{const o=ft.getAttribute('aria-expanded')!=='true';ft.setAttribute('aria-expanded',o);ft.querySelector('.arrow').textContent=o?'▾':'▸';box.classList.toggle('open',o)});q.addEventListener('input',render);const h=decodeURIComponent(location.hash.slice(1)),hs=h&&S.find(e=>e.dataset.series===h);if(hs||new URLSearchParams(location.search).get('type')==='series'){setType('series');render()}if(hs)addEventListener('DOMContentLoaded',()=>{hs.querySelector('.voir').click();hs.scrollIntoView({block:'center'})})`;
await writeFile(
  new URL("site/articles.html", root),
  shell(
    "Article list · ACOUPedia",
    `<h1>Posts</h1>
<p class=refintro>Every post on the blog since 2019.</p>
<div class=refbar><input class=psearch type=search placeholder="Search post titles" aria-label="Search post titles" autocomplete=off><span class="segtog rsort"><button type=button data-sort=new aria-pressed=true class=active>Newest</button><button type=button data-sort=old aria-pressed=false>Oldest</button><button type=button data-sort=az aria-pressed=false>A–Z</button></span><button type=button class=ftoggle aria-expanded=false><span class=arrow>▸</span> Filters</button></div>
${artFilters}
<p class="meta gctl"><button type=button data-all=shut>Collapse all</button> · <button type=button data-all=open>Expand all</button></p>
<section class=artlist>${artDefault}</section><ul class=serpool hidden>${serItems}</ul>
<script>{const C=${JSON.stringify(artCfg)};${artClient}}</script>`,
    "articles.html",
  ),
);

await writeFile(new URL("site/posts.json", root), JSON.stringify(Object.fromEntries(posts.map((p) => [p.id, [p.title.replace(/\s+/g, " "), excerpt(p), "", [new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), guests[p.id] && `guest post by ${guests[p.id]}`].filter(Boolean).join(" · "), p.link]]))));
const inSeries = new Map(seriesList.flatMap(([name, ps]) => ps.map((p) => [p.id, name] as const)));
const short = /^(Gap Week|Fireside|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission)/i;
const pos = (d: string) => {
  const y = +d.slice(0, 4);
  return ((Date.parse(d) - Date.UTC(y, 0, 1)) / (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1))) * 100;
};
const dot = (p: Post, cls: string) => `<a class="${cls}" href="${postHref(p.id)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}" style="left:${pos(p.date).toFixed(2)}%"></a>`;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grid = months.map((_, i) => `<i style="left:${((i / 12) * 100).toFixed(2)}%"></i>`).join("");
const vdot = (p: Post) => `<a class="d${inSeries.has(p.id) ? " s" : short.test(p.title) ? " o" : ""}" href="${postHref(p.id)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}"></a>`;
const vertical = years
  .toReversed()
  .map((y) => {
    const ps = posts.filter((p) => p.date.startsWith(y));
    const starts = new Map(seriesList.map(([name, all]) => [all.find((p) => p.date.startsWith(y))?.id, name] as const).filter(([id]) => id != null));
    const rows = months
      .map((mo, i) => {
        const mp = ps.filter((p) => +p.date.slice(5, 7) === i + 1);
        if (!mp.length) return "";
        const labs = mp.filter((p) => starts.has(p.id)).map((p) => `<a class=vlab href="${serHref(starts.get(p.id)!)}">${esc(starts.get(p.id)!)}</a>`);
        return `<div class=mo><span class=meta>${mo}</span><span class=dots>${mp.map(vdot).join("")}${labs.join("")}</span></div>`;
      })
      .join("");
    return `<section class=yr><h2>${y}</h2>${rows}</section>`;
  })
  .join("");
const yearBlocks = years
  .toReversed()
  .map((y) => {
    const ps = posts.filter((p) => p.date.startsWith(y));
    const essays = ps.filter((p) => !inSeries.has(p.id) && !short.test(p.title));
    const shorts = ps.filter((p) => !inSeries.has(p.id) && short.test(p.title));
    const lanes: number[][] = [];
    const rows = seriesList
      .map(([name, all]) => [name, all.filter((p) => p.date.startsWith(y))] as const)
      .filter(([, sp]) => sp.length)
      .map(([name, sp]) => {
        const start = pos(sp[0].date), end = pos(sp.at(-1)!.date), w = name.length * 0.72 + 1.5;
        const right = end + w <= 100;
        const span = right ? [start - 0.5, end + w] : [start - w, end + 0.5];
        let lane = lanes.findIndex((l) => l.every((x, i) => i % 2 || span[1] < x || span[0] > l[i + 1]));
        if (lane < 0) lane = lanes.push([]) - 1;
        lanes[lane].push(span[0], span[1]);
        return `<div class=ser style="--lane:${lane + 2}"><i class=span style="left:${start.toFixed(2)}%;width:${(end - start).toFixed(2)}%"></i>${sp.map((p) => dot(p, "d s")).join("")}<a class=lab href="${serHref(name)}" style="${right ? `left:${end.toFixed(2)}%` : `right:${(100 - start).toFixed(2)}%`}">${esc(name)}</a></div>`;
      })
      .join("");
    return `<section class=yr><h2>${y}</h2><div class=track style="--lanes:${lanes.length + 2}">${grid}<div class=ser style="--lane:0">${essays.map((p) => dot(p, "d")).join("")}</div><div class=ser style="--lane:1">${shorts.map((p) => dot(p, "d o")).join("")}</div>${rows}</div></section>`;
  })
  .join("");
await writeFile(
  new URL("site/timeline.html", root),
  shell(
    "Timeline · ACOUPedia",
    `<div class=wide><h1>Timeline</h1>
<p class="meta legend"><span><span class="d"></span> essay</span><span><span class="d o"></span> short post</span><span><span class="d s"></span> series part</span></p>
<div class=frise><div class=months>${months.map((m, i) => `<span style="left:${((i / 12) * 100).toFixed(2)}%">${m}</span>`).join("")}</div>
${yearBlocks}</div><div class=vt>${vertical}</div></div>`,
    "timeline.html",
  ),
);

const refPosts: Record<string, [string, string, string]> = JSON.parse(await read("extract/posts.json"));
const periods: Record<string, string> = { prehistory: "Prehistory", "near-east": "Ancient Near East", greece: "Archaic and Classical Greece", hellenistic: "Hellenistic world", "roman-republic": "Roman Republic", "roman-empire": "Roman Empire", "late-antiquity": "Late Antiquity", medieval: "Middle Ages", "early-modern": "Early modern", "19th-century": "Nineteenth century", "world-wars": "World Wars", contemporary: "Contemporary", transhistorical: "Across periods", fiction: "Invented worlds" };
const periodOrder = Object.keys(periods);
const byDate = (hits: Hit[]) => [...hits].sort((x, y) => (refPosts[x.post]?.[1] ?? "").localeCompare(refPosts[y.post]?.[1] ?? ""));
const pageOf = new Map<string, string>();
for (const c of built) pageOf.set(slugify(c.title), c.slug);
const conceptFor = (name: string) => pageOf.get(slugify(name)) ?? pageOf.get(slugify(name.replace(/^(the |battle of |siege of )/i, "")));
type RefEntry = { id: string; head: string; meta: string; hits: Hit[]; data: Record<string, string | number> };
type RefCat = [string, string];
const refEntry = (e: RefEntry, i: number) => `<div class=post id="${e.id}" data-i=${i} ${Object.entries(e.data).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ")}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${e.head}</span> <span class=meta>${e.meta}</span><ul hidden></ul></div>`;
const refLabels = ["Bibliography", "Names", "Glossary"];
const refDesc = ["Every book, article, ancient source, film and game cited.", "The people, places, wars and fictional worlds discussed.", "Technical and foreign terms used, and the expressions coined on the blog."];
const refClient = String.raw`const clear=document.querySelector('.fclear'),ft=document.querySelector('.ftoggle'),L=document.querySelector('.reflist'),E=[...L.querySelectorAll(':scope > .post')],q=document.querySelector('.psearch'),also=document.querySelector('.also');let sort=C.sorts[0],group=C.group0;const sel=Object.fromEntries(C.dims.map(d=>[d,'all']));const nr=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const head=(t,link)=>{const h=document.createElement('h2');h.textContent=t;if(link){const a=document.createElement('a');a.className='xl';a.href=link;a.textContent='in Bibliography ›';h.append(' ',a)}return h};const cmp={n:(a,b)=>b.dataset.n-a.dataset.n||a.dataset.a.localeCompare(b.dataset.a),a:(a,b)=>a.dataset.a.localeCompare(b.dataset.a)};const near=(a,b)=>{const k=a.length>=8?2:1;if(Math.abs(a.length-b.length)>k)return false;let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];let m=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));m=Math.min(m,c[j])}if(m>k)return false;p=c}return p[b.length]<=k};const hit=(s,w,fz)=>w.every(x=>s.includes(x)||fz&&x.length>=4&&s.split(' ').some(t=>near(x,t)));const has=(e,d,v)=>e.dataset[d].split(' ').includes(v);const render=()=>{const w=nr(q.value).split(' ').filter(Boolean);L.dataset.sort=sort;const ok=(e,skip)=>C.dims.every(d=>d===skip||sel[d]==='all'||has(e,d,sel[d])),inType=e=>ok(e);{const base=w.length?E.filter(e=>hit(e.dataset.s,w,false)):E;for(const b of document.querySelectorAll('.filters button[data-d]')){const d=b.dataset.d,v=b.dataset.v,n=base.filter(e=>ok(e,d)&&(v==='all'||has(e,d,v))).length;b.querySelector('.n').textContent=n.toLocaleString('en');b.classList.toggle('zero',!n)}}const act=C.dims.filter(d=>sel[d]!=='all');clear.hidden=!act.length;ft.lastChild.textContent=' Filters'+(act.length?' ('+act.length+')':'');let keep=E.filter(e=>inType(e)&&hit(e.dataset.s,w,false)),fuzzy=false;if(!keep.length&&w.length){keep=E.filter(e=>inType(e)&&hit(e.dataset.s,w,true));fuzzy=keep.length>0}const rk=e=>{if(!w.length)return 0;const t=e._t??=nr(e.querySelector('.voir').textContent);return w.every(x=>t.split(' ').some(y=>y.startsWith(x)))?0:w.every(x=>t.includes(x))?1:2};const by=(a,b)=>rk(a)-rk(b)||cmp[sort](a,b);const out=[];if(fuzzy){const p=document.createElement('p');p.className='meta';p.textContent='No exact match. Close spellings:';out.push(p)}const fic=sel.t==='fic'&&C.worlds,gk=fic||!group||sel[group]!=='all'?'':group;L.dataset.g=fic?'w':gk;if(fic){const g=Map.groupBy(keep,e=>e.dataset.w);for(const [k,es] of [...g].sort((a,b)=>b[1].reduce((s,e)=>s+ +e.dataset.n,0)-a[1].reduce((s,e)=>s+ +e.dataset.n,0))){out.push(head(k,'bibliography.html?q='+encodeURIComponent(k)));out.push(...es.sort(by))}}else{if(gk){const g=Map.groupBy(keep,e=>e.dataset[gk]||'');const ord=[...C.ax[gk].filter(k=>g.has(k)),...[...g.keys()].filter(k=>!C.ax[gk].includes(k))];for(const k of ord){const h=head(C.lab[gk][k]||'Other');h.id='grp-'+k;out.push(h,...g.get(k).sort(by))}}else out.push(...keep.sort(by))}if(!keep.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.push(p)}L.replaceChildren(...out);const p=new URLSearchParams();if(q.value)p.set('q',q.value);for(const d of act)p.set(d,sel[d]);if(sort!==C.sorts[0])p.set('sort',sort);if(group!==C.group0)p.set('group',group);history.replaceState(null,'',(p.size?'?'+p:location.pathname)+location.hash);elsewhere(w)};const setSel=(d,v)=>{sel[d]=v;for(const b of document.querySelectorAll('.filters button[data-d="'+d+'"]')){const on=b.dataset.v===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};const setGroup=g=>{group=g;for(const b of document.querySelectorAll('.rgroup button')){const on=b.dataset.group===g;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};document.querySelector('.filters').addEventListener('click',e=>{const b=e.target.closest('button[data-d]');if(b){setSel(b.dataset.d,b.dataset.v);if(b.dataset.d===group&&b.dataset.v!=='all')setGroup('');render()}});clear.addEventListener('click',()=>{for(const d of C.dims)setSel(d,'all');render()});document.querySelector('.rgroup').addEventListener('click',e=>{const b=e.target.closest('button');if(b){setGroup(b.dataset.group);render()}});ft.addEventListener('click',()=>{const o=ft.getAttribute('aria-expanded')!=='true';ft.setAttribute('aria-expanded',o);ft.querySelector('.arrow').textContent=o?'▾':'▸';document.querySelector('.filters').classList.toggle('open',o)});document.querySelector('.rsort').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;sort=b.dataset.sort;for(const x of b.parentElement.children){const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on)}render()});let X;const loadX=()=>X??=fetch('refsearch.json').then(r=>r.json());const elsewhere=async w=>{if(!w.length){also.hidden=true;return}const x=await loadX();if(nr(q.value).split(' ').filter(Boolean).join(' ')!==w.join(' '))return;const parts=[];x.forEach((list,i)=>{if(i===C.page)return;let n=list.filter(s=>hit(s,w,false)).length;if(!n)n=list.filter(s=>hit(s,w,true)).length;if(n){const a=document.createElement('a');a.href=C.files[i]+'?q='+encodeURIComponent(q.value);a.textContent=C.labels[i]+' ('+n+')';parts.push(a)}});also.replaceChildren();if(parts.length){also.append('Also in ');parts.forEach((a,i)=>{if(i)also.append(', ');also.append(a)});also.hidden=false}else also.hidden=true};q.addEventListener('input',render);q.addEventListener('focus',loadX,{once:true});let D;const load=()=>D??=fetch(C.data).then(r=>r.json());for(const ev of ['pointerover','touchstart','focusin'])L.addEventListener(ev,load,{once:true,passive:true});q.addEventListener('focus',load,{once:true});const fr=s=>encodeURIComponent(s).replace(/-/g,'%2D'),jump=(l,t)=>{const w=t.split(' ');return l+'#:~:text='+(w.length<=8?fr(t):fr(w.slice(0,4).join(' '))+','+fr(w.slice(-4).join(' ')))};const item=(d,id,qs)=>{const [ti,da,li]=d.posts[id]||['','',''];const l=document.createElement('li'),m=document.createElement('span'),s=document.createElement('span'),c=document.createElement('span');m.className='meta';m.textContent=da.slice(0,4);c.className='src';c.textContent=ti.replace(/^Collections: /,'');s.append(c);for(const [t,ref,rec] of qs){const b=document.createElement('span'),a=document.createElement('a');b.className='q';if(rec){const k=document.createElement('span');k.className='rec';k.textContent='recommends';b.append(k,' ')}b.append('“'+t+'”'+(ref?' ':''));if(ref){const r=document.createElement('span');r.className='meta';r.textContent=ref;b.append(r)}a.className='go';a.href=jump(li,t);a.dataset.id=id;a.target='_blank';a.rel='noopener';a.setAttribute('aria-label','Read in context');b.append(' ',a);s.append(b)}l.append(m,s);return l};L.addEventListener('click',async e=>{const v=e.target.closest('.post > .voir');if(!v)return;const p=v.parentElement,u=p.querySelector('ul');if(u.childElementCount)return;const d=await load();const groups=[];for(const [id,t,ref,rec] of d.hits[p.dataset.i]){const g=groups.at(-1);if(g&&g[0]===id)g[1].push([t,ref,rec]);else groups.push([id,[[t,ref,rec]]])}const hr=g=>g[1].some(x=>x[2])?1:0;groups.sort((a,b)=>hr(b)-hr(a));for(const g of groups)u.append(item(d,...g));window.paintRead?.(u)});const P=new URLSearchParams(location.search);q.value=P.get('q')??'';for(const d of C.dims){const v=P.get(d);if(v&&document.querySelector('.filters button[data-d="'+d+'"][data-v="'+v+'"]'))setSel(d,v)}if(P.has('group'))setGroup(P.get('group'));if(C.dims.some(d=>sel[d]!=='all'))ft.click();const sb=P.get('sort')&&document.querySelector('.rsort button[data-sort="'+P.get('sort')+'"]');if(sb)sb.click();else if(P.size)render();addEventListener('DOMContentLoaded',()=>{const h=location.hash.slice(1),t=h&&document.getElementById(h);if(t){q.value='';for(const d of C.dims)setSel(d,'all');render();t.querySelector('.voir').click();t.scrollIntoView({block:'center'})}})`;
type Dim = { key: string; label: string; items: [string, string][]; group?: boolean };
const refPage = async (page: number, intro: string, sorts: [string, string][], dims: Dim[], entries: RefEntry[], extra: { worlds?: boolean } = {}) => {
  const by = (x: RefEntry, y: RefEntry) => String(x.data.a).localeCompare(String(y.data.a));
  entries = entries.toSorted(sorts[0][0] === "n" ? (x, y) => +y.data.n - +x.data.n || by(x, y) : by);
  const file = refPages[page], title = refLabels[page], data = file.replace(".html", ".json");
  const hits = entries.map((e) => byDate(e.hits).reverse().map((h) => [h.post, h.quote, h.ref && !h.quote.includes(h.ref) ? h.ref : "", ...(h.stance === "recommends" ? [1] : [])]));
  const used = [...new Set(hits.flat().map((h) => h[0] as number))];
  await writeFile(new URL(`site/${data}`, root), JSON.stringify({ posts: Object.fromEntries(used.map((id) => [id, refPosts[id]])), hits }));
  const live = dims.map((d) => ({ ...d, items: d.items.filter(([k]) => entries.some((e) => String(e.data[d.key]).split(" ").includes(k))) }));
  const nOf = (d: string, k: string) => (k === "all" ? entries.length : entries.filter((e) => String(e.data[d]).split(" ").includes(k)).length).toLocaleString("en");
  const gdims = live.filter((d) => d.group);
  const filters = `<aside class=filters aria-label=Filters><div class=fdim><span class=fl>Group by</span><div class="fopts rgroup"><button type=button data-group="" aria-pressed=false>None</button>${gdims.map((d, i) => `<button type=button data-group=${d.key} aria-pressed=${!i}${i ? "" : " class=active"}>${d.label}</button>`).join("")}</div></div><div class=fhd><b>Filters</b><button type=button class=fclear hidden>Clear all</button></div>${live.map((d) => `<div class=fdim><span class=fl>${d.label}</span><div class=fopts>${[["all", "All"] as [string, string], ...d.items].map(([k, l], i) => `<button type=button data-d=${d.key} data-v=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${nOf(d.key, k)}</span></button>`).join("")}</div></div>`).join("")}</aside>`;
  const g0 = live[0], groups = g0.items.map(([k, l]) => [k, l, entries.filter((e) => String(e.data[g0.key]) === k)] as const);
  const order = new Map(entries.map((e, i) => [e, i]));
  const body = groups.map(([k, l, es]) => `<h2 id="grp-${k}">${l}</h2>` + es.map((e) => refEntry(e, order.get(e)!)).join("\n")).join("");
    const cfg = { page, files: refPages, labels: refLabels, data, sorts: sorts.map(([k]) => k), dims: live.map((d) => d.key), group0: g0.key, ax: Object.fromEntries(live.map((d) => [d.key, d.items.map(([k]) => k)])), lab: Object.fromEntries(live.map((d) => [d.key, Object.fromEntries(d.items)])), dl: Object.fromEntries(live.map((d) => [d.key, d.label])), worlds: !!extra.worlds };
  return writeFile(new URL(`site/${file}`, root), shell(`${title} · ACOUPedia`, `<h1>${title}</h1>
<p class=refintro>${intro}</p>
<div class=refbar><input class=psearch type=search placeholder="Search the ${title.toLowerCase()}" aria-label="Search the ${title.toLowerCase()}" autocomplete=off><span class="segtog rsort">${sorts.map(([k, l], i) => `<button type=button data-sort=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l}</button>`).join("")}</span></div>
<button type=button class=ftoggle aria-expanded=false><span class=arrow>▸</span> Filters</button>
${filters}
<p class="meta also" hidden></p>
<p class="meta gctl"><button type=button data-all=shut>Collapse all</button> · <button type=button data-all=open>Expand all</button></p>
<section class="mentions reflist" data-g=${g0.key}>${body}</section>
<script>{const C=${JSON.stringify(cfg)};${refClient}}</script>`, file));
};
const workFam = (k: string) => (["book", "article", "document"].includes(k) ? "sch" : k === "ancient" ? "anc" : ["fiction", "film", "tv", "game"].includes(k) ? "fic" : "oth");
const media: [string, string, string][] = [["book", "Books", "book"], ["article", "Articles", "article"], ["blog", "Blog posts", "blog post"], ["podcast", "Podcasts", "podcast"], ["video", "Videos", "video"], ["website", "Websites", "website"], ["ancient", "Ancient & medieval sources", "source"], ["document", "Official documents", "document"], ["speech", "Speeches & letters", "speech"], ["art", "Music & visual works", "work"], ["fiction", "Novels", "novel"], ["film", "Films", "film"], ["tv", "TV", "TV"], ["game", "Games", "game"], ["other", "Other", "other"]];
const mediumAt = new Map(media.map(([k], i) => [k, i]));
for (const k of Object.keys(workSubjects)) if (!ref.works.some((w) => w.key === k)) problems.push(`extract/work-subjects.json: "${k}" is not a work`);
const authorPage = new Map(W.all.filter((e) => e.cited).flatMap((e) => [...e.forms, ...e.aka].map((f) => [slugify(f), e.slug] as const)));
const byAuthor = Map.groupBy(ref.works, (w) => w.author ?? "");
const works: RefEntry[] = ref.works.map((w) => {
  const n = postCount(w), au = w.by ?? "";
  const names = namesOf(w.by, authors).map((x) => { const ap = authorPage.get(slugify(x)); return ap ? `<a href=${ap}.html>${esc(x)}</a>` : esc(x); }).join(", ");
  return { id: "w-" + slugify(w.key), head: `<i>${esc(w.title)}</i>`, hits: w.hits,
    meta: `<span class=kindl>${media[mediumAt.get(w.medium) ?? media.length - 1][2]} · </span>` + [[names, w.year].filter(Boolean).join(", "), plural(n, "post"), w.recommended ? "recommended" : "", `<a class=xl href="${ofWork.get(w)!.slug}.html">page ›</a>`].filter(Boolean).join(" · "),
    data: { n, a: norm(w.title.replace(/^(the|a|an) /i, "")), t: mediumAt.has(w.medium) ? w.medium : "other", x: w.period, j: (workSubjects[w.key] ?? []).join(" "), f: w.recommended ? 1 : 0, s: norm(`${w.title} ${au} ${w.year ?? ""}`) } };
});
await refPage(0, refDesc[0], [["a", "A–Z"], ["n", "Most cited"]],
  [{ key: "t", label: "Type", items: media.map(([k, l]) => [k, l]), group: true }, { key: "x", label: "Period", items: periodOrder.map((k) => [k, periods[k]]), group: true }, { key: "j", label: "Subject", items: [["military", "Military"], ["politics", "Politics and law"], ["society", "Economy and society"], ["religion", "Religion"], ["scholarship", "Scholarship and method"]] }, { key: "f", label: "Recommended", items: [["1", "Recommended only"]] }], works);
await writeFile(new URL("site/refsearch.json", root), JSON.stringify([works.map((e) => e.data.s), [], []]));

const formRe = (e: Entity) => new RegExp(`(?<![\\p{L}])(?:${e.forms.toSorted((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[\\p{L}]*`, "giu");
const quotes = (e: Entity, seen: Set<Entity>) => {
  const re = formRe(e);
  const groups = [...Map.groupBy(e.hits.filter((h) => postById.has(h.post)), (h) => h.post)].sort((a, b) => postById.get(b[0])!.date.localeCompare(postById.get(a[0])!.date));
  if (!groups.length) return "";
  return `<h2 id=in-the-posts>In the posts</h2><ul class=quotes>${groups.map(([id, hs]) => {
    const p = postById.get(id)!;
    return `<li><p class=qpost><a href="${postHref(id)}">${esc(ofPost.get(id)!.title)}</a> <span class=meta>${p.date.slice(0, 4)}${guests[id] ? ` · guest post by ${esc(guests[id])}` : ""}${hs.some((h) => h.stance === "recommends") ? " · recommended here" : ""}</span></p>${hs.map((h) => `<p>“${linkify(bold(h.quote.replace(/[“"]([^”"]*)[”"]/g, "‘$1’"), re), e, seen)}” <a class=go href="${esc(jumpLink(p.link, h.quote))}" aria-label="Read in context"></a></p>`).join("")}</li>`;
  }).join("")}</ul>`;
};
const byName = (a: Entity, b: Entity) => a.title.localeCompare(b.title, "en", { sensitivity: "base" });
for (const e of W.all) {
  if (e.article || e.post || e.parts) continue;
  const seen = new Set<Entity>();
  const origin = e.from ? workByTitle.get(slugify(e.from)) : undefined;
  const works = e.cited ?? [];
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<h1>${tname(e)}</h1>${also(e)}${portrait(e)}<p class="meta facts">${facts(e)}</p><p class=summary>${linkify(esc(e.gloss), e, seen)}</p>${origin ? `<p class=lead>From ${link(origin)}.</p>` : ""}
<section class=related>${quotes(e, seen)}${block("Works cited on the blog", works)}${block("See also", e.related, "see-also")}${LF}</section>`)]);
}

const typeLabel: Record<string, string> = { essay: "Essay", series: "Series part", fireside: "Fireside", short: "Short post", guest: "Guest post" };
const postGroups: [string, string[]][] = [["Fiction", ["fiction"]], ["People", ["figure"]], ["Authors, artists and scholars", ["author"]], ["Peoples and states", ["state"]], ["Places", ["place"]], ["Institutions", ["institution"]], ["Wars and events", ["event"]], ["Gods, myths and literary figures", ["myth"]], ["Weapons, vehicles and ships", ["thing"]], ["Terms", ["term"]], ["Works cited", ["work"]], ["Other", ["topic", "other", "cat"]]];
for (const e of W.all) {
  if (!e.post) continue;
  const p = e.post, name = seriesOf.get(p.id), parts = name ? series.get(name)! : [], i = parts.indexOf(p);
  const sibling = (q: Post | undefined, label: string) => (q ? ` <a href="${postHref(q.id)}">${label}</a>` : "");
  const topics = (subjectsOf.get(p.id) ?? []).filter(([, n]) => n >= 3).slice(0, 10).map(([c]) => ofArticle.get(c.slug)!);
  const here = (W.inPost.get(p.id) ?? []).filter((x) => !topics.includes(x)).sort(byName);
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<p class="meta kicker">Blog post</p><h1>${esc(e.title)}</h1><p class="meta facts">${day(p.date)} · ${typeLabel[typeOf(p)]}${guests[p.id] ? ` by ${esc(guests[p.id])}` : ""}</p>${name ? `<p class=lead>Part ${i + 1} of ${parts.length} in the series <a href="${serHref(name)}"><em>${esc(name)}</em></a>.${[sibling(parts[i - 1], "‹ Previous"), sibling(parts[i + 1], "Next ›")].filter(Boolean).join(" ·")}</p>` : ""}
<blockquote class=excerpt>${esc(e.gloss)}</blockquote><p class=out><a href="${esc(p.link)}" data-id=${p.id}>Read the post on A Collection of Unmitigated Pedantry</a></p>
<section class=related>${block("Articles", topics)}${postGroups.map(([label, kinds]) => block(label, here.filter((x) => kinds.includes(x.universe ? "fiction" : x.kind)))).join("")}${LF}</section>`)]);
}

for (const e of W.all) {
  if (!e.parts) continue;
  const n = new Map<Entity, number>();
  for (const p of e.parts) for (const x of W.inPost.get(p.id) ?? []) if (!x.work) n.set(x, (n.get(x) ?? 0) + 1);
  const top = [...n].filter(([, k]) => k >= Math.min(2, e.parts!.length)).sort((a, b) => b[1] - a[1] || b[0].posts.size - a[0].posts.size).slice(0, 48).map(([x]) => x);
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<p class="meta kicker">Blog series</p><h1><em>${esc(e.title)}</em></h1>${also(e)}<p class="meta facts">Series · ${e.parts.length} parts · ${span(e)}</p><p class=summary>${esc(e.gloss)}</p>
<ol class=partlist>${e.parts.map((p) => `<li><a href="${postHref(p.id)}" data-id=${p.id}>${esc(ofPost.get(p.id)!.title)}</a> <span class=meta>${day(p.date)}</span></li>`).join("")}</ol>
<section class=related>${block("Articles", top.filter((x) => x.article))}${block("Recurring names and terms", top.filter((x) => !x.article).sort(byName))}${LF}</section>`)]);
}

const more = (e: Entity) => {
  const from = [...(linkedFrom.get(e) ?? [])].filter((o) => o !== e && !e.related.includes(o) && !e.cited?.includes(o)).sort((a, b) => +!!b.article - +!!a.article || b.posts.size - a.posts.size);
  return from.length ? `<h2>Linked from</h2><p class=links>${from.slice(0, 40).map(link).join(" · ")}${from.length > 40 ? ` <span class=meta>and ${from.length - 40} more</span>` : ""}</p>` : "";
};
const repo = "https://github.com/s0lness/ACOUPedia";
await writeFile(new URL("site/contribute.html", root), shell("Contribute · ACOUPedia", `<h1>Contribute</h1><p class=summary>ACOUPedia is open: anyone can fix a page, and the whole site lives in a public repository.</p>
<article>
<h2 id=fix>Fix a page</h2>
<p>Every page ends with a link. On one of the ${built.length} written articles it reads <em>Edit this article on GitHub</em> and opens the article’s source file in GitHub’s editor: make your changes, describe them, and GitHub turns them into a proposed edit reviewed before going live. All you need is a free GitHub account.</p>
<p>On the short entries the link reads <em>Report a problem with this page</em> and opens a pre-filled form. Say what is wrong: a bad definition, two entries for the same person, or a wrong category.</p>
<h2 id=missing>Something is missing</h2>
<p>If a person, place, term or book from the blog has no entry, or a subject deserves a full article, <a href="${repo}/issues/new" target=_blank rel=noopener>open an issue</a> with its name and, if you have one, a link to a post where it appears.</p>
<h2 id=rules>What an article may say</h2>
<p>Articles summarize what ${bret} writes on the blog, rather than making independent historical claims. Every factual sentence cites a specific sentence from the blog, and arguments are attributed to him. Nothing is added from outside the blog. The full style guide is <a href="${repo}/blob/main/writing.md" target=_blank rel=noopener>writing.md</a> in the repository.</p>
<h2 id=built>How the site is built</h2>
<p>Posts are fetched from the blog’s public feed. For each post, the people, places, terms and works it mentions were extracted with AI assistance, each with a quote checked word for word against the original text. The written articles were drafted the same way from every sentence mentioning their subject, then edited by the maintainer.</p>
<p>A single script turns all of it into plain HTML pages. There is no database and no server: the pages are static files hosted on Cloudflare Pages, rebuilt whenever the repository changes. The <a href="${repo}" target=_blank rel=noopener>repository</a> explains how to build the site locally.</p>
<h2 id=licence>Licence</h2>
<p>The code is under the MIT licence and the written articles under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target=_blank rel=noopener>CC BY-SA 4.0</a>, like Wikipedia’s text. Sentences quoted from the blog remain ${bret}’s.</p>
<h2 id=contact>Contact</h2>
<p>For anything about the site, <a href="${repo}/issues" target=_blank rel=noopener>open an issue on GitHub</a>. The site is maintained by <a href="https://sylve.org">Sylve Chevet</a> and is not affiliated with ${bret}.</p>
</article>`));
const suggest = (e: Entity) => `<p class="meta suggest">${e.article
  ? `<a href="${repo}/edit/main/pages/${e.slug}.md" target=_blank rel=noopener>Edit this article on GitHub ›</a>`
  : `<a href="${repo}/issues/new?title=${encodeURIComponent(e.title)}&body=${encodeURIComponent(`Page: https://acoup.sylve.org/${e.slug}\n\nWhat is wrong:\n`)}" target=_blank rel=noopener>Report a problem with this page ›</a>`}</p>`;
const indexed = (e: Entity) => !!e.article || !!e.parts;
for (const [e, html] of pending) await writeFile(new URL(`site/${e.slug}.html`, root), html.replace("<title>", indexed(e) ? "<title>" : `<meta name=robots content="noindex,follow"><title>`).replace(LF, more(e)).replace("</main>", `${suggest(e)}</main>`));
const site = "https://acoup.sylve.org";
await writeFile(new URL("site/sitemap.xml", root), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["", "start", "articles", "timeline", "bibliography", "all", "lists", "contribute", ...pending.filter(([e]) => indexed(e)).map(([e]) => e.slug)].map((s) => `<url><loc>${site}/${s}</loc></url>`).join("")}</urlset>`);
await writeFile(new URL("site/robots.txt", root), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);


const dims: [string, string, [string, string, [string, string][]?][]][] = [
  ["kind", "Type", [["figure", "People", Object.entries(rolePlural).slice(0, 5)], ["author", "Authors, artists and scholars", Object.entries(rolePlural).slice(5)], ["state", "Peoples and states"], ["place", "Places"], ["institution", "Institutions"], ["event", "Wars and events"], ["myth", "Gods, myths and literary figures"], ["thing", "Weapons, vehicles and ships"], ["term", "Terms", [...langLists.map((l): [string, string] => [slugify(l.title.slice(0, -langSuffix.length)), l.title.slice(0, -langSuffix.length)]), ["foreign", "Other languages"], ["coined", "Coined by Devereaux"]]], ["work", "Works", [["book", "Books"], ["ancient", "Ancient and medieval sources"], ["article", "Articles"], ["game", "Games"], ["screen", "Films and TV"], ["novel", "Novels"], ["blog", "Blog posts"], ["podcast", "Podcasts"], ["video", "Videos"], ["website", "Websites"], ["document", "Laws, treaties and official documents"], ["speech", "Speeches and letters"], ["art", "Music and visual works"]]], ["topic", "Topics"], ["cat", "Cats"]]],
  ["world", "Setting", [["roman", "Roman", Object.entries(periodLabel).slice(0, 3)], ["greek", "Greek", Object.entries(periodLabel).slice(3)], ["other", "Other ancient", Object.entries(regionLabel)], ["medieval", "Medieval", Object.entries(medievalLabel)], ["modern", "Modern", Object.entries(eraLabel)], ["general", "Across periods"], ["fiction", "Fiction", Object.entries(W.universes)]]],
  ["domain", "Subject", [["military", "Military", Object.entries(militaryLabel)], ["politics", "Politics and law"], ["society", "Economy and society"], ["religion", "Religion"], ["scholarship", "Scholarship and method"]]],
];
const tally = new Map<string, number>();
for (const r of JSON.parse(indexJson) as [string, string, string, string, number, string, string, number, string[], string, string][]) {
  if (r[2] === "post" || r[2] === "series") continue;
  for (const k of [`kind=${r[2]}`, r[9] && `kind=${r[2]}:${r[9]}`, r[5] && `world=${r[5]}`, r[5] && r[10] && `world=${r[5]}:${r[10]}`, ...r[6].split(" ").filter(Boolean).map((d) => `domain=${d}`)]) if (k) tally.set(k, (tally.get(k) ?? 0) + 1);
}
const leaf = (q: string, label: string) => `<li><a href="all.html?${q}">${esc(label)}</a> <span class=n>${(tally.get(q) ?? 0).toLocaleString("en")}</span>`;
await writeFile(new URL("site/browse.html", root), shell("Browse · ACOUPedia", `<h1>Browse</h1><p class=refintro>Every entry is filed three ways: by type, by setting and by subject. Pick a branch to open it in <a href=all.html>All entries</a>, where the three can be combined.</p>
<div class=tree>${dims.map(([dim, name, values]) => `<section><h2>${name}</h2><ul>${values.filter(([v]) => tally.has(`${dim}=${v}`)).map(([v, label, kids]) => `${leaf(`${dim}=${v}`, label)}${kids?.some(([k]) => tally.has(`${dim}=${v}:${k}`)) ? `<ul>${kids.filter(([k]) => tally.has(`${dim}=${v}:${k}`)).map(([k, l]) => `${leaf(`${dim}=${v}:${k}`, l)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul></section>`).join("")}</div>`, "browse.html"));
await writeFile(new URL("site/all.html", root), shell("All entries · ACOUPedia", `<h1>All entries</h1>
<div class=browse><div class=refbar><input class=psearch type=search placeholder="Filter entries" aria-label="Filter entries" autocomplete=off>${dims.map(([key, label, items]) => `<details class=dd data-dim=${key}><summary>${label}<span class=picked></span></summary><div class=ddm>${items.map(([v, t, subs]) => `<label><input type=checkbox value=${v}> <span class=l>${t}</span>${subs ? `<button type=button class=exp aria-expanded=false aria-label="Show ${t} by type">▸</button>` : ""} <span class=n></span></label>${subs ? `<div class=subs hidden>${subs.map(([sv, st]) => `<label><input type=checkbox value=${v}:${sv}> <span class=l>${st}</span> <span class=n></span></label>`).join("")}</div>` : ""}`).join("")}</div></details>`).join("")}</div>
<p class=status><span class="meta count"></span><span class=tags></span><span class="segtog bsort"><button type=button data-sort=n>Most cited<span class=dir></span></button><button type=button data-sort=a>A–Z<span class=dir></span></button></span></p><ul class="pages blist"></ul><button type=button class=more hidden>Show more</button></div>`, "all.html"));

const most = (kinds: string[]) => W.all.filter((e) => kinds.includes(e.universe ? "fiction" : e.kind)).sort((a, b) => b.posts.size - a.posts.size).slice(0, 8);
await writeFile(new URL("site/index.html", root), shell("ACOUPedia", `<div class=home><header class=hero><h1><b>ACOUP</b>edia</h1>
<p class=summary>An encyclopedia of ${blog}, the blog of ${bret}. An unofficial fan tribute, not affiliated with or endorsed by him, built with the help of artificial intelligence and reviewed by <a href="https://sylve.org">Sylve Chevet</a>.</p></header>
<h2 class=hh>The blog</h2><nav class="cards blog">${[
  ["start.html", "Start here", "Eight core series to start with."],
  ["articles.html", "Posts", `All ${posts.length} posts and the ${seriesList.length} multi-part series.`],
  ["timeline.html", "Timeline", "Every post since 2019 on one chart."],
  ["bibliography.html", "Bibliography", "Every book, article, ancient source, film and game cited."],
].map(([href, t, d]) => `<a href=${href}><b>${t}</b><span>${d}</span></a>`).join("")}</nav>
<h2 class=hh>Encyclopedia</h2><nav class=cards>${[
  ["all.html", "All entries", "Browse and filter every person, place, event, term and work mentioned on the blog."],
  ["browse.html", "Browse", "The whole classification on one page: every kind, world and domain with its count, from Roman rulers to naval warfare."],
  ["contribute.html", "Contribute", "Fix a page, report a mistake, suggest a subject, or read how the site is built."],
].map(([href, t, d]) => `<a href=${href}><b>${t}</b><span>${d}</span></a>`).join("")}</nav>
<h2 class="hh sub">Ideas of the blog</h2><ul class="pages two">${(byGroup.get("Ideas and arguments") ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a><p>${esc(c.summary)}</p></li>`).join("")}</ul>
<h2 class="hh sub">Articles by theme</h2><div class=parts>${contents}</div>
<h2 class="hh sub">Most cited</h2><div class=parts>${([["People", ["figure"]], ["Authors, artists and scholars", ["author"]], ["Peoples and places", ["state", "place"]], ["Wars and events", ["event"]], ["Terms", ["term"]], ["Works", ["work"]], ["Fiction", ["fiction"]]] as [string, string[]][]).map(([label, kinds]) => `<section><h2>${label}</h2><ul>${most(kinds).map((e) => `<li>${link(e)}</li>`).join("")}</ul></section>`).join("")}</div></div>`, "index.html"));

console.log(`${pending.length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
