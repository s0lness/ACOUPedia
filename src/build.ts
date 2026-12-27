import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, jumpLink, norm, slugify, type Concept, type Mention, type Post } from "./corpus";
import { namesOf, type Authors } from "./authors";
import { buildEntities, domainLabel, epochLabel, eraLabel, placeLabel, subPlaceLabel, fieldLabel, medievalLabel, periodLabel, regionLabel, rolePlural, scholars, type Entity } from "./entities";
import { fictionLabel, hue, kindLabel, roleLabel } from "./labels";
import { diagrams, standalone } from "./diagrams";
import { loadReference, postCount, type Hit } from "./reference";
import type { Row } from "./client/search";

const root = new URL("../", import.meta.url);
const out = new URL(`${process.env.OUT ?? "site"}/`, root);
const read = async (path: string) => readFile(new URL(path, root), "utf8");
const concepts: Concept[] = JSON.parse(await read("data/concepts.json"));
const titles = new Map(concepts.map((c) => [c.slug, c.title]));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const problems: string[] = [];
const cssVersion = Bun.hash(await read("src/wiki.css")).toString(36);
const site = "https://acoup.sylve.org";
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
      return `<div class=post data-post=${first.post}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(first.title.replace(/\s+/g, " "))}</span>${pageLink(postHref(first.post))}<ul hidden></ul></div>`;
    })
    .join("\n");
}

type Drink = { post: number; title: string; date: string; link: string; sentence: string; jump: string };
const drinks: Drink[] = JSON.parse(await read("data/drinks.json"));
const drinkSection = () => {
  const [first] = drinks, last = drinks.at(-1)!;
  const month = (d: string) => new Date(d).toLocaleString("en", { month: "long", year: "numeric" });
  return `<section class=drinks><h2 id="the-tally">The tally</h2><p>Played through the whole blog, the game comes to <b>${drinks.length} drinks</b> in ${new Set(drinks.map((d) => d.post)).size} posts, from <a href="${esc(first.link)}" data-id=${first.post}>${esc(first.title.replace(/^Collections: /, ""))}</a> (${month(first.date)}) to ${month(last.date)}. Taken as shots of 4 cl, that is ${(drinks.length * 0.04).toFixed(1)} litres of spirits, about ${(drinks.length * 4 / 70).toFixed(1)} bottles; taken as 33 cl beers, ${Math.round(drinks.length * 0.33)} litres. Not every one is marked: of a glossary of military terms, the blog says “just be drinking for the whole glossary, more or less.”</p></section>`;
};

const nav: [string, [string, string][]][] = [
  ["The blog", [["start.html", "Start here"], ["articles.html", "All posts"], ["timeline.html", "Timeline"], ["bibliography.html", "Bibliography"], ["random-post.html", "Random post"]]],
  ["Encyclopedia", [["all.html", "All entries"], ["overviews.html", "Overviews"], ["browse.html", "Browse"], ["random.html", "Random entry"], ["about.html", "About"], ["contribute.html", "Contribute"]]],
];
const glass = `<svg viewBox="0 0 16 16" width=14 height=14 aria-hidden=true><circle cx=6.5 cy=6.5 r=4.5 fill=none stroke=currentColor stroke-width=1.3 /><path d="M10 10l4.5 4.5" stroke=currentColor stroke-width=1.3 stroke-linecap=round /></svg>`;
const searchForm = () => `<form class=search role=search action=all.html><label>${glass}<input name=q type=search placeholder="Search ACOUPedia" aria-label="Search ACOUPedia" autocomplete=off></label><div class=results hidden></div></form><button type=button class=searchx aria-label="Close search"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden=true><path d="M16 10H4M9 5l-5 5 5 5"/></svg></button><button type=button class=searchb aria-label="Search">${glass}</button>`;
let jsVersion = "";
const siteBlurb = "A wiki about A Collection of Unmitigated Pedantry, Bret Devereaux’s history blog.";
const blurb = (main: string, here: string) => {
  const own = here === "index.html" ? "" : (main.match(/<p class=summary>([\s\S]*?)<\/p>/)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  return own ? `${own.replace(/[.]$/, "")}. From ACOUPedia, a wiki about the history blog A Collection of Unmitigated Pedantry.` : siteBlurb;
};
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=icon href=favicon.svg type="image/svg+xml">
<title>${esc(title)}</title><meta name=description content="${blurb(main, here)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${blurb(main, here)}"><meta property="og:site_name" content=ACOUPedia><meta property="og:type" content=website><meta property="og:image" content="${site}/card.png"><meta name="twitter:card" content=summary><link rel=stylesheet href="wiki.css?v=${cssVersion}">
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
<script src="wiki.js?v=${jsVersion}" defer></script>
</head><body><nav class=bar><button type=button class=menub aria-expanded=false aria-controls=drawer aria-label=Menu><svg viewBox="0 0 20 20" width=20 height=20 aria-hidden=true><path d="M2 4.5h16M2 10h16M2 15.5h16" stroke=currentColor stroke-width=1.6 stroke-linecap=round /></svg></button><a class=brand href=index.html><b>ACOUP</b>edia</a>${searchForm()}<span class=navl>${nav.map(([group, links]) => `<span class=navg><span class=navt tabindex=0${links.some(([href]) => href === here) ? " aria-current=true" : ""}>${group}</span><span class=navm>${links.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}</span></span>`).join("")}</span></nav><div class=scrim></div><aside class=drawer id=drawer aria-label=Menu><a class=brand href=index.html><b>ACOUP</b>edia</a>${nav.map(([group, links]) => `<p class=meta>${group}</p>${links.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}`).join("")}<button type=button class=themerow><span aria-hidden=true>☀️</span>Dark mode<span class=state></span></button></aside><main>${external(main)}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
</body></html>
`;
const summary = (html: string) => {
  const text = html.replace(/<[^>]+>/g, "").trimEnd();
  return `<p class=summary>${html}${text && !/[.!?…]['"’”)\]]*$/.test(text) ? "." : ""}</p>`;
};
const external = (html: string) => html.replace(/<a ([^>]*?)href="(https?:)/g, '<a $1target=_blank rel=noopener href="$2');

await rm(out, { recursive: true, force: true });
await mkdir(new URL("m/", out), { recursive: true });
await mkdir(new URL("p/", out), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("wiki.css", out));
await copyFile(new URL("src/favicon.svg", root), new URL("favicon.svg", out));
await copyFile(new URL("src/card.png", root), new URL("card.png", out));

const sections = [
  "Ideas and arguments", "Economy and society",
  "Armies and soldiers", "Weapons, fortifications and fleets",
  "Rome", "Greece and the Hellenistic world", "Beyond Greece and Rome", "Medieval and modern wars",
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

const kicker = /^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i;
const series = new Map<string, Post[]>();
const sameSeries = (a: string, b: string) => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
for (const p of posts.filter((p) => /,? Part [IVXL\d]+/i.test(p.title)).sort((a, b) => a.date.localeCompare(b.date))) {
  const name = p.title.replace(kicker, "").split(/,? Part [IVXL\d]+/i)[0].replace(/\s+/g, " ").trim().replace(/[?:,.]+$/, "");
  const known = [...series.keys()].find((n) => sameSeries(norm(n).replace(/[^a-z0-9]+/g, " ").trim(), norm(name).replace(/[^a-z0-9]+/g, " ").trim()));
  series.set(known ?? name, [...(series.get(known ?? name) ?? []), p]);
}
for (const p of posts) {
  if (/,? Part [IVXL\d]+/i.test(p.title)) continue;
  const t = p.title.replace(kicker, "").replace(/\s+/g, " ");
  const name = [...series.keys()].find((n) => series.get(n)!.length > 1 && new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[,:.?] `, "i").test(t));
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

const seriesSummary: Record<string, string> = JSON.parse(await read("data/series.json"));
const excerpt = (p: Post) => {
  const t = (p.paragraphs.find((x) => x.length > 160) ?? p.paragraphs[0] ?? "").replace(/\s+/g, " ").trim();
  return t.length > 340 ? t.slice(0, t.lastIndexOf(" ", 330)) + "…" : t;
};
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const mediumLabel: Record<string, string> = { book: "Book", article: "Article", blog: "Blog", podcast: "Podcast", video: "Video", website: "Website", ancient: "Ancient or medieval source", document: "Official document", speech: "Speech or letter", art: "Music or visual work", fiction: "Novel", play: "Play", poem: "Poem", film: "Film", tv: "TV series", game: "Game" };
const authors: Authors = JSON.parse(await read("extract/authors.json"));
const periodWorld: Record<string, string> = { prehistory: "other", "near-east": "other", greece: "greek", hellenistic: "greek", "roman-republic": "roman", "roman-empire": "roman", "late-antiquity": "roman", medieval: "medieval", "early-modern": "modern", "19th-century": "modern", "world-wars": "modern", contemporary: "modern", transhistorical: "general", fiction: "fiction" };
const modernPeriods: Record<string, string> = JSON.parse(await read("extract/modern-periods.json"));
const ancientPeriods: Record<string, string> = JSON.parse(await read("extract/ancient-periods.json"));
const yearEra = (y: number) => (y >= 1991 ? "today" : y >= 1946 ? "cold-war" : y >= 1939 ? "ww2" : y >= 1919 ? "interwar" : y >= 1914 ? "ww1" : y >= 1800 ? "19th-century" : "early-modern");
const listed = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : (l[0] ?? ""));
const moved: Record<string, string> = JSON.parse(await read("extract/redirects.json"));
const W = buildEntities({
  held: Object.keys(moved),
  addresses: JSON.parse(await read("extract/addresses.json")),
  authors,
  placeOf: (w) => {
    const world = periodWorld[w.period];
    if (world && world !== "fiction") return [world, world === "modern" ? (modernPeriods[w.key] ?? (eraLabel[w.period] ? w.period : "")) : periodLabel[w.period] ? w.period : ""];
    return w.year && w.year >= 1500 ? ["modern", yearEra(w.year)] : undefined;
  },
  articles: built, names: ref.names, terms: ref.terms, works: ref.works, posts, series: seriesList, isForeign,
  aliases: JSON.parse(await read("data/aliases.json")), warn: (problem) => problems.push(problem),
  workGloss: (w) => `${mediumLabel[w.medium] ?? "Work"}${w.by ? ` by ${listed(namesOf(w.by, authors))}` : ""}${w.year ? `, ${w.year < 0 ? `${-w.year} BC` : w.year}` : ""}.`,
  seriesGloss: (name) => seriesSummary[name] ?? "",
  postTitle: (p) => plain(p.title),
  postGloss: excerpt,
});
const glosses: Record<string, string> = JSON.parse(await read("data/glosses.json"));
for (const e of W.all) if (!e.article && !e.post) e.gloss = (glosses[e.slug] ?? e.gloss).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
for (const slug of Object.keys(glosses)) if (!W.all.some((e) => e.slug === slug)) console.log(`  data/glosses.json: no page "${slug}"`);
for (const e of W.all) if (e.kind === "other") console.log(`  ${e.slug}: no kind, set "cat" in extract/names-map.json`);
const ofArticle = new Map(W.all.filter((e) => e.article).map((e) => [e.article!.slug, e]));
const ofPost = new Map(W.all.filter((e) => e.post).map((e) => [e.post!.id, e]));
const ofSeries = new Map(W.all.filter((e) => e.parts).map((e) => [e.title, e]));
const ofWork = new Map(W.all.filter((e) => e.work).map((e) => [e.work!, e]));
const workByTitle = new Map<string, Entity>();
for (const e of W.all.toSorted((a, b) => b.posts.size - a.posts.size)) if (e.work && !workByTitle.has(slugify(e.title))) workByTitle.set(slugify(e.title), e);
const serHref = (name: string) => `${ofSeries.get(name)!.slug}.html`;
const postHref = (id: number) => `${ofPost.get(id)!.slug}.html`;
const tname = (e: Entity) => (e.italic || e.work ? `<i>${esc(e.title)}</i>` : e.parts ? `<em>${esc(e.title)}</em>` : esc(e.title));
const link = (e: Entity) => `<a href="${e.slug}.html">${tname(e)}</a>`;
const block = (label: string, es: Entity[], id = "") => (es.length ? `<h2${id ? ` id=${id}` : ""}>${label}</h2><p class=links>${es.map(link).join("&nbsp;· ")}</p>` : "");

const clip = (t: string) => (t.length > 110 ? t.slice(0, t.lastIndexOf(" ", 105)) + "…" : t);
const workGroup: Record<string, string> = { book: "book", ancient: "ancient", article: "article", game: "game", film: "screen", tv: "screen", fiction: "novel", play: "novel", poem: "novel", blog: "blog", podcast: "podcast", video: "video", website: "website", speech: "speech", art: "art" };
const wikipedia: Record<string, string> = JSON.parse(await read("data/wikipedia.json"));
const langSuffix = "-language terms";
const langLists = W.lists.filter((l) => l.title.endsWith(langSuffix)).sort((a, b) => b.members.length - a.members.length);
const langOf = (e: Entity) => { const l = e.lists.find((x) => x.title.endsWith(langSuffix)); return l ? slugify(l.title.slice(0, -langSuffix.length)) : e.origin === "foreign" && e.lang && e.lang !== "English" ? "foreign" : ""; };
const subtypes: Record<string, string> = JSON.parse(await read("extract/subtypes.json"));
const subtypeLabel: Record<string, Record<string, string>> = { state: { state: "States and empires", people: "Peoples and tribes", dynasty: "Dynasties and houses" }, event: { war: "Wars and campaigns", battle: "Battles and sieges" }, myth: { fictional: "Fictional characters", god: "Gods and mythical figures" } };
for (const [k, v] of Object.entries(subtypes)) if (!W.all.some((e) => e.slug === k && subtypeLabel[e.kind]?.[v])) problems.push(`extract/subtypes.json: "${k}": "${v}" matches nothing`);
const subKind = (e: Entity) => e.kind === "term" ? (e.origin === "coined" ? "coined" : langOf(e)) : e.work ? (workGroup[e.work.medium] ?? "document") : (e.role ?? (e.kind === "myth" ? (e.universe ? "fictional" : "god") : (subtypes[e.slug] ?? "")));
const images: Record<string, { src: string; w: number; h: number; post: number }> = JSON.parse(await read("data/images.json"));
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
  const p = ancientPeriods[e.slug] ?? e.period ?? e.era ?? "";
  return periodLabel[p] && periodWorld[p] === e.world ? p : "";
};
{
  const known = new Set(W.all.flatMap((e) => (e.work ? [e.work.key, e.slug] : [e.slug])));
  for (const [k, v] of Object.entries(modernPeriods)) if (!known.has(k) || !eraLabel[v]) problems.push(`extract/modern-periods.json: "${k}": "${v}" matches nothing`);
}
const places: Record<string, string> = JSON.parse(await read("extract/places.json"));
const periodsOf: Record<string, string> = JSON.parse(await read("extract/periods.json"));
const epochSubs: Record<string, Record<string, string>> = { antiquity: { greece: periodLabel.greece, hellenistic: periodLabel.hellenistic, "roman-republic": periodLabel["roman-republic"], "roman-empire": periodLabel["roman-empire"], "late-antiquity": periodLabel["late-antiquity"] }, medieval: medievalLabel, modern: Object.fromEntries(Object.entries(eraLabel).filter(([k]) => k !== "ukraine")) };
const split = (v: string) => v.split(":") as [string, string?];
for (const [k, v] of Object.entries(places)) if (!W.all.some((e) => e.slug === k) || (v && (!placeLabel[split(v)[0]] || (split(v)[1] && !subPlaceLabel[split(v)[0]]?.[split(v)[1]!])))) problems.push(`extract/places.json: "${k}": "${v}" matches nothing`);
for (const [k, v] of Object.entries(periodsOf)) if (!W.all.some((e) => e.slug === k) || (v && (!epochLabel[split(v)[0]] || (split(v)[1] && !epochSubs[split(v)[0]]?.[split(v)[1]!])))) problems.push(`extract/periods.json: "${k}": "${v}" matches nothing`);
const regionPlace: Record<string, string> = { carthage: "mena:carthage", egypt: "mena:egypt", "near-east": "mena:levant", persia: "mena:persia", europe: "europe", steppe: "asia:steppe", asia: "asia:east", "americas-africa": "americas:indigenous" };
const whereOf = (e: Entity): [place: string, period: string] => {
  const w = (e.work ? periodWorld[e.work.period] : e.world) ?? "", sub = e.universe ? "" : eraOf(e), tail = sub && `:${sub === "ukraine" ? "today" : sub}`;
  const [place, period] = w === "fiction" ? [e.universe ? `fiction:${e.universe}` : "fiction", ""] : w === "greek" || w === "roman" ? [w, `antiquity${tail}`] : w === "other" ? [regionPlace[sub] ?? "", "antiquity"] : w === "medieval" ? ["europe", `medieval${tail}`] : w === "modern" ? ["", `modern${tail}`] : ["", ""];
  return [places[e.slug] ?? place, periodsOf[e.slug] ?? period];
};
const whereLabel = (v: string, top: Record<string, string>, subs: Record<string, Record<string, string>>) => subs[split(v)[0]]?.[split(v)[1] ?? ""] ?? top[split(v)[0]];
const domains: Record<string, string> = JSON.parse(await read("extract/domains.json"));
for (const [k, v] of Object.entries(domains)) if ((v && !domainLabel[v]) || !W.all.some((e) => e.slug === k)) problems.push(`extract/domains.json: "${k}": "${v}" matches nothing`);
const extraSubjects: Record<string, string> = JSON.parse(await read("extract/extra-subjects.json"));
for (const [k, v] of Object.entries(extraSubjects)) if (!domainLabel[v] || !W.all.some((e) => e.slug === k)) problems.push(`extract/extra-subjects.json: "${k}": "${v}" matches nothing`);
const roleSubject: Record<string, string> = { commander: "military", strategist: "military", ruler: "politics", religious: "religion", maker: "society" };
const citedSubjects = (e: Entity) => {
  const n = new Map<string, number>();
  for (const c of e.cited ?? []) for (const d of workSubjects[c.work?.key ?? ""] ?? []) n.set(d, (n.get(d) ?? 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1]);
  return top.filter(([, k]) => k >= top[0][1] / 2).slice(0, 2).map(([d]) => d);
};
const derivedSubjects = (e: Entity) => (domains[e.slug] === "" ? [] : e.kind === "thing" ? ["military"] : e.kind === "myth" && !e.universe ? ["religion"] : [...(roleSubject[e.role ?? ""] ? [roleSubject[e.role!]] : []), ...(e.kind === "author" ? citedSubjects(e) : [])]);
const statedSubjects = (e: Entity) => (e.work ? (workSubjects[e.work.key] ?? []) : e.domain || domains[e.slug] ? [e.domain ?? domains[e.slug]] : []);
const domainsOf = (e: Entity) => [...new Set([...(statedSubjects(e).length ? statedSubjects(e) : derivedSubjects(e)), ...(extraSubjects[e.slug] ? [extraSubjects[e.slug]] : [])])];
const fields: Record<string, Record<string, string>> = Object.fromEntries(Object.entries(JSON.parse(await read("extract/fields.json")) as Record<string, string>).map(([k, v]) => [k, Object.fromEntries(v.split(" ").map((x) => x.split(":")))]));
const bySlug = new Map(W.all.map((e) => [e.slug, e]));
{
  for (const [k, v] of Object.entries(fields)) for (const [d, f] of Object.entries(v)) if (!fieldLabel[d]?.[f] || !bySlug.has(k) || !domainsOf(bySlug.get(k)!).includes(d)) problems.push(`extract/fields.json: "${k}": "${d}:${f}" matches no entry of that subject`);
}
const fieldOf = (e: Entity, d: string) => fields[e.slug]?.[d] ?? "";
const indexRows: Row[] = W.all.map((e) => [e.slug, e.title, e.kind, e.post ? "" : clip(e.gloss), e.posts.size, whereOf(e)[0], domainsOf(e).flatMap((d) => (fieldOf(e, d) ? [d, `${d}:${fieldOf(e, d)}`] : [d])).join(" "), (e.article ? 1 : 0) | (e.italic ? 2 : 0), [...new Set([...e.aka, ...e.forms])].filter((f) => f !== e.title).slice(0, 8), subKind(e), whereOf(e)[1]]);
const indexJson = JSON.stringify(indexRows);
const cardMeta = (e: Entity) => (e.post || e.parts ? kindLabel[e.kind] : `${e.article ? "Overview" : e.role ? roleLabel[e.role] : kindLabel[e.kind]} · ${plural(e.posts.size, "post")}`);
const shards = [...Map.groupBy(W.all, (e) => e.slug[0])].map(([key, es]) => [key, JSON.stringify(Object.fromEntries(es.map((e) => [e.slug, [e.title, e.gloss, cardMeta(e)]])))] as const);
for (const [key, json] of shards) await writeFile(new URL(`p/${key}.json`, out), json);
await writeFile(new URL("index.json", out), indexJson);
const bundle = await Bun.build({ entrypoints: [Bun.fileURLToPath(new URL("src/client/main.ts", root))], minify: true, format: "iife" });
const js = await bundle.outputs[0].text();
await writeFile(new URL("wiki.js", out), js);
jsVersion = Bun.hash(js).toString(36);

const LF = "<!--linked-from-->";
const pending: [Entity, string][] = [];
const linkedFrom = new Map<Entity, Set<Entity>>();
const backlink = (to: Entity, from: Entity) => (linkedFrom.get(to) ?? linkedFrom.set(to, new Set()).get(to)!).add(from);
const pageLink = (href: string) => `&nbsp;<a class=xl href="${href}" aria-label="Open the page"></a>`;
const linkify = (html: string, self: Entity, seen: Set<Entity>) => {
  let skip = 0;
  return html.split(/(<[^>]+>)/).map((s) => {
    if (s.startsWith("<")) {
      if (/^<(a|h2)\b/.test(s)) skip++; else if (/^<\/(a|h2)>/.test(s)) skip--;
      if (s.startsWith("<h2")) seen.clear();
      const to = bySlug.get(/^<a href="([^".#]+)\.html"/.exec(s)?.[1] ?? "");
      if (to) seen.add(to);
      return s;
    }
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
const creditCue = /\b(?:authors?|editors?|directors?|creators?|writers?|developers?|publishers?|makers?|showrunners?|producers?|hosts?|designers?|studio|wrote|directed|created|cited for|known for)\b/i;
const stopWord = /^(?:of|the|and|in|on|at|to|for|from|with|a|an|de|des|du|la|le|et|der|die|das|von|und|early|late|central|ancient|medieval|modern)$/i;
const shortTitle = (t: string) => t.split(/[:(]/)[0].trim();
const shortTitles = new Map<string, number>();
for (const w of W.all) if (w.kind === "work") shortTitles.set(shortTitle(w.title), (shortTitles.get(shortTitle(w.title)) ?? 0) + 1);
const creditPhrase = /\b(?:(?:co-)?(?:authors?|editors?|directors?) of|compiler of|cited for|known for|wrote|behind) /i;
const workNoun = /^(?:[\p{L}\p{N}'’-]+ ){0,4}?(?:articles?|stud(?:y|ies)|papers?|chapters?|essays?|notes?|surveys?|critiques?|volumes?|collections?|sourcebooks?|handbooks?|catalogues?|blogs?|manuals?|histor(?:y|ies)|biograph(?:y|ies)|commentar(?:y|ies)|translations?|poems?|accounts?|autobiograph(?:y|ies)|works|books|odes|songs|lexicon|tables|experiments|principle)(?![\p{L}])/u;
const credited = (text: string, e: Entity) => {
  const [first, second] = e.cited!, anchor = (w: Entity, label: string) => (backlink(w, e), `<a href="${w.slug}.html">${label}</a>`);
  const cue = e.cited!.length === 1 ? creditPhrase.exec(text) : null;
  if (cue) {
    const at = cue.index + cue[0].length, rest = text.slice(at);
    const noun = workNoun.exec(rest)?.[0];
    const phrase = (noun && noun + (/^(?: \p{Lu}[\p{L}'’-]*)+/u.exec(rest.slice(noun.length))?.[0] ?? "")) ?? (/^(?:the )?[\p{Lu}\p{N}]/u.test(rest) ? /^[^,;(]*/.exec(rest)![0].trim() : "");
    if (phrase) return text.slice(0, at) + anchor(first, phrase) + rest.slice(phrase.length);
  }
  const name = (w: Entity) => anchor(w, `<i>${esc(shortTitle(w.title) || w.title)}</i>`), more = e.cited!.length - 2;
  const list = !second ? name(first) : more === 1 ? `${name(first)}, ${name(second)} and ${name(e.cited![2])}` : more > 1 ? `${name(first)}, ${name(second)} and ${more} other works` : `${name(first)} and ${name(second)}`;
  return `${text.replace(/\.$/, "")}. Cited on the blog for ${list}`;
};
const ownWorks = (text: string, e: Entity) => {
  const works = [...(e.cited ?? [])].sort((a, b) => b.title.length - a.title.length), linked = new Set<Entity>();
  let out = text;
  const tryForm = (w: Entity, form: string, full: boolean, next = "") => {
    const article = form.match(/^(The|A|An) (.+)$/), core = article ? article[2] : form, n = form.split(" ").length;
    if (core.length < 4) return;
    const quote = (t: string) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-–—]/g, "[-–—]").replace(/['’]/g, "['’]").replace(/ (?:and|&amp;) /g, " (?:and|&amp;) ");
    const lead = article ? `(?:[${article[1][0]}${article[1][0].toLowerCase()}]${article[1].slice(1)} )?` : "";
    const others = W.find(core).filter((m) => m.len === core.length && m.e !== w).map((m) => m.e);
    const shared = !full && shortTitles.get(form)! > 1;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${lead}${quote(core)}(?![\\p{L}\\p{N}])${next ? `(?! ${quote(next)})` : ""}`, "iu");
    const exact = new RegExp(`^${lead}${quote(core)}$`, "u");
    out = out.split(/(<a\b.*?<\/a>)/).map((part, at, parts) => {
      if (linked.has(w) || part.startsWith("<a")) return part;
      return part.replace(re, (m, pos: number) => {
        const capital = /^\p{Lu}/u.test(m.replace(/^(?:the|an?) /i, ""));
        const clash = others.some((o) => !(capital && /^\p{Ll}/u.test(o.title)));
        const clause = (parts.slice(0, at).join("") + part.slice(0, pos)).replace(/<[^>]+>/g, "").split(/[,;.]/).pop()!;
        if (!exact.test(m) && !full && n < 2) return m;
        if (clash && !full && !(article && m.startsWith(article[1]) && pos > 0)) return m;
        if ((clash || shared || !exact.test(m) || (!full && n === 1)) && !creditCue.test(clause)) return m;
        linked.add(w);
        backlink(w, e);
        return `<a href="${w.slug}.html">${m}</a>`;
      });
    }).join("");
  };
  for (const w of works) tryForm(w, w.title.replace(/\s+/g, " ").trim(), true);
  for (const w of works) for (const form of [shortTitle(w.title), w.title.split(": ")[1] ?? "", w.title.match(/\(([^)]+ [^)]+ [^)]+)\)/)?.[1] ?? "", w.title.split(/, |(?<=\p{Ll}{3})\. /u)[0]]) if (!linked.has(w)) tryForm(w, form.trim(), false);
  for (const w of works) {
    const ws = w.title.replace(/\s+/g, " ").trim().split(" ");
    for (let n = ws.length - 1; n >= 3 && !linked.has(w); n--) if (!stopWord.test(ws[n - 1])) tryForm(w, ws.slice(0, n).join(" "), false, stopWord.test(ws[n]) ? "" : ws[n]);
  }
  return linked.size || !e.cited?.length ? out : credited(out, e);
};
const span = (e: Entity) => {
  const ys = [...e.posts].map((id) => postById.get(id)?.date.slice(0, 4)).filter(Boolean).sort();
  return ys.length ? (ys[0] === ys.at(-1) ? ys[0] : `${ys[0]}–${ys.at(-1)}`) : "";
};
const hueOf = (period: string, world?: string) => {
  const [top, sub = ""] = split(period);
  return top === "modern" || top === "medieval" ? top : sub.startsWith("roman") ? "roman" : sub === "greece" || sub === "hellenistic" ? "greek" : !sub && (world === "roman" || world === "greek") ? world : "other";
};
const pill = (href: string, label: string, icon = "") => `<a class=tag style="--o:${label.replace(/<[^>]*>/g, "").length + (icon ? 2 : 0)}" href="${href}">${icon ? `<span class="${icon}">${label}</span>` : label}</a>`;
const named = (place: string, period: string) => (place === "roman" && (split(period)[1] ?? "").startsWith("roman")) || (place === "greek" && split(period)[1] === "greece");
const placePill = (base: string, v: string, periods: string[]) => (periods.some((x) => named(v, x)) ? "" : pill(`${base}?place=${v}`, whereLabel(v, placeLabel, subPlaceLabel), "k k-pin"));
const periodPill = (base: string, v: string, world?: string) => pill(`${base}?period=${v}`, whereLabel(v, epochLabel, epochSubs), `w w-${hueOf(v, world)}`);
const domainPill = (base: string, v: string) => pill(`${base}?domain=${v}`, fieldLabel[split(v)[0]]?.[split(v)[1] ?? ""] ?? domainLabel[split(v)[0]], `k k-s-${split(v)[0]}`);
const factLine = (pills: (string | false | undefined)[], rest: (string | false | undefined)[]) => {
  const row = pills.filter(Boolean).join(" "), tail = rest.filter(Boolean).join(" · ");
  return row ? `<span class="pills${tail ? " dot" : ""}">${row}</span>${tail && `<span class=rest>${tail}</span>`}` : tail;
};
const facts = (e: Entity) => factLine([
  pill(`all.html?kind=${e.kind}${subKind(e) ? `:${subKind(e)}` : ""}`, e.kind === "term" ? (e.origin === "coined" ? "Term coined by Devereaux" : e.lang && e.lang !== "English" ? `${esc(e.lang)} term` : "Term") : e.work ? (mediumLabel[e.work.medium] ?? "Work") : e.role ? roleLabel[e.role] : e.universe && e.kind === "thing" ? "Object or creature" : kindLabel[e.kind], `k k-${hue[e.kind] ?? "none"}`),
  e.article && pill("overviews.html", "Overview"),
  e.universe && fictionLabel[e.kind] && pill("all.html?place=fiction", "Fictional", "k k-fiction"),
  e.universe && pill(`all.html?place=fiction:${e.universe}`, esc(e.universe === "other" && e.from ? e.from : W.universes[e.universe]), "k k-pin"),
  !scholars.has(e.role ?? "") && !e.universe && whereOf(e)[0] && whereOf(e)[0] !== "fiction" && placePill("all.html", whereOf(e)[0], [whereOf(e)[1]]),
  !scholars.has(e.role ?? "") && whereOf(e)[1] && periodPill("all.html", whereOf(e)[1], e.world),
  ...domainsOf(e).filter((d) => domainLabel[d]).map((d) => domainPill("all.html", fieldOf(e, d) ? `${d}:${fieldOf(e, d)}` : d)),
], [
  e.work?.recommended && "recommended",
  `<a href="${e.article ? "#every-mention" : e.hits.some((h) => postById.has(h.post)) ? "#in-the-posts" : `articles.html?about=${e.slug}`}">${plural(e.posts.size, "post")}</a>`,
  (["figure", "author", "state", "place", "institution", "event", "myth", "thing"].includes(e.kind) || (e.kind === "term" && e.origin === "foreign")) && wikipedia[e.slug] && `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(wikipedia[e.slug].replace(/ /g, "_"))}">Wikipedia</a>`,
]);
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
  const re = pattern(c), drinksHtml = c.slug === "clausewitz-drinking-game" ? drinkSection() : "";
  const used = [...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => +n))].map((n) => mentions.get(n)).filter((m): m is Mention => !!m);
  noteNo = new Map(used.map((m, i) => [m.n, i + 1]));
  citeSeen = new Map();
  const notes = used.length ? `<h2 id=notes>Notes</h2><ol class=notes>${used.map((m, i) => `<li id=n${i + 1}><a class=back href=#c${i + 1}>${i + 1}</a><span>${bold(m.sentence, re)} <a class=src href="${esc(m.jump)}">${esc(m.title.replace(/\s+/g, " "))}, ${m.date.slice(0, 4)}</a></span></li>`).join("")}</ol>` : "";
  const seen = new Set<Entity>();
  for (const s of c.links) { const o = ofArticle.get(s); if (o) backlink(o, ent); }
  const body = linkify(render(text, c.slug, mentions), ent, seen);
  await writeFile(new URL(`m/${c.slug}.json`, out), JSON.stringify(Object.fromEntries([...Map.groupBy(c.mentionList, (m) => m.post)].map(([id, ms]) => [id, ms.map((m) => [m.n, m.sentence, m.jump])]))));
  pending.push([ent, shell(
      c.title,
      `<h1>${tname(ent)}</h1>${also(ent)}<p class="meta facts">${facts(ent)}</p>${mainLine(mainIds)}${toc(body + drinksHtml)}<article data-re="${esc(re.source)}" data-fl=${re.flags}>${body}</article>${drinksHtml}
<section class=related>${block("See also", seeAlso, "see-also")}
${LF}${notes}</section>
<section class=mentions data-src="m/${c.slug}.json"><h2 id=every-mention>Every mention</h2>${allMentions(c.mentionList)}</section>`,
    )]);
}
for (const [name] of seriesList) if (!seriesSummary[name]) problems.push(`data/series.json: no summary for "${name}"`);
const seriesItem = (name: string, ps: Post[], data: string) => `<li class=serli ${data}data-series=${seriesId(name)}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(name)}</span>${pageLink(serHref(name))} <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span>${seriesSummary[name] ? `<p class=sum>${esc(seriesSummary[name])}</p>` : ""}<ul hidden>${ps.map((p) => `<li><a href="${postHref(p.id)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></li>`;

const byGroup = Map.groupBy(built, (c) => c.group);
const contents = sections
  .map((g) => `<section><h2>${esc(g)}</h2><ul>${(byGroup.get(g) ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a></li>`).join("")}</ul></section>`)
  .join("");

const startHere: [series: string, why: string][] = [
  ["The Siege of Gondor", "The siege of Minas Tirith in Jackson’s film and Tolkien’s book, checked against real sieges. The blog’s first series."],
  ["This. Isn’t. Sparta", "The historical Spartan state: helots, the agoge and its military record, compared with the legend."],
  ["The Fremen Mirage", "The idea that hardy, poor peoples beat rich, settled ones, checked against the historical record."],
  ["Bread, How Did They Make It", "How pre-modern farmers grew grain and lived from it."],
  ["Logistics, How Did They Do It", "How pre-modern armies were fed and moved."],
  ["Clothing, How Did They Make It", "How cloth was made, from fibre to garment, and who did the work."],
  ["The Universal Warrior", "Whether warriors of all times and cultures share one experience and ethos."],
  ["How to Roman Republic 101", "How the Roman Republic was governed: assemblies, magistrates and the Senate."],
];
for (const [name] of startHere) if (!series.has(name)) problems.push(`start.html: unknown series "${name}"`);
await writeFile(
  new URL("start.html", out),
  shell(
    "Start here · ACOUPedia",
    `<header class="hero page"><h1>Start here</h1><p class=refintro>A reading order for newcomers to ${bret}’s ${blog}.</p></header>
<ol class=start-list>${startHere.filter(([name]) => series.has(name)).map(([name, why]) => `<li><a class=name href="${serHref(name)}">${esc(name)}</a><p>${esc(why)}</p></li>`).join("")}</ol>`,
    "start.html",
  ),
);
{
  const slugs = new Set(W.all.map((e) => e.slug));
  for (const [from, to] of Object.entries(moved)) {
    if (!slugs.has(to)) problems.push(`extract/redirects.json: "${from}" points to no page "${to}"`);
    if (slugs.has(from)) problems.push(`extract/redirects.json: "${from}" is a page again`);
  }
}
await writeFile(new URL("_redirects", out), ["/series /articles?t=series", "/series.html /articles?t=series", "/names /all", "/names.html /all", "/glossary /all?kind=term", "/glossary.html /all?kind=term", "/lists /browse", "/lists.html /browse", ...W.lists.map((l) => `/${l.slug} /${l.href}`)].map((r) => r + " 301\n").join("") + W.redirects.map(([from, to]) => `/${from} /${to.slug} 301\n`).join("") + Object.entries(moved).map(([from, to]) => `/${from} /${to} 301\n`).join(""));
const subjectsOf = new Map<number, [Built, number][]>();
for (const c of built) for (const [id, ms] of Map.groupBy(c.mentionList, (m) => m.post)) (subjectsOf.get(id) ?? subjectsOf.set(id, []).get(id)!).push([c, ms.length]);
for (const l of subjectsOf.values()) l.sort((a, b) => b[1] - a[1]);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const typeOf = (p: Post) => guests[p.id] ? "guest" : seriesOf.has(p.id) ? "series" : /^Fireside/i.test(p.title) ? "fireside" : /^(Gap Week|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission|Things You Might)|Hiatus/i.test(p.title.trim()) ? "short" : "essay";
const minor = (p: Post) => typeOf(p) === "short" || typeOf(p) === "fireside";
const noFacets = { place: [] as string[], period: [] as string[], domain: [] as string[], about: [] as string[] };
const facetsOf = (ids: number[]) => {
  const seen = new Map<Entity, number>(), tally = { place: new Map<string, number>(), period: new Map<string, number>(), domain: new Map<string, number>() };
  for (const id of ids) {
    for (const e of W.inPost.get(id) ?? []) if (!e.post && !e.parts && e.kind !== "author") seen.set(e, (seen.get(e) ?? 0) + e.hits.filter((h) => h.post === id).length);
    for (const [c, n] of subjectsOf.get(id) ?? []) seen.set(ofArticle.get(c.slug)!, (seen.get(ofArticle.get(c.slug)!) ?? 0) + n);
  }
  if (seen.size < 6) return noFacets;
  let total = 0, placed = 0;
  const add = (m: Map<string, number>, k: string, w: number) => m.set(k, (m.get(k) ?? 0) + w);
  for (const [e, n] of seen) {
    const w = 1 + Math.log2(1 + n), [place, period] = whereOf(e);
    total += w;
    placed += w;
    if (e.work) placed -= w;
    if (place && !e.work) for (const k of new Set([split(place)[0], place])) add(tally.place, k, w);
    if (period && !e.work) for (const k of new Set([split(period)[0], period])) add(tally.period, k, w);
    for (const d of domainsOf(e)) { add(tally.domain, d, w); if (fieldOf(e, d)) add(tally.domain, `${d}:${fieldOf(e, d)}`, w); }
  }
  const pick = (m: Map<string, number>, of: number, floor: number, narrow: number) =>
    [...m].filter(([k, w]) => !k.includes(":") && w / of >= floor).sort((x, y) => y[1] - x[1]).slice(0, 2).filter(([, w], _, top) => w >= top[0][1] * 0.6).map(([k, w]) => {
      const sub = [...m].filter(([x]) => x.startsWith(`${k}:`)).sort((x, y) => y[1] - x[1])[0];
      return sub && sub[1] / w >= narrow ? sub[0] : k;
    });
  const place = pick(tally.place, placed, 0.25, 0.6);
  return { about: [], place, period: place[0]?.startsWith("fiction") ? [] : pick(tally.period, placed, 0.25, 0.5), domain: pick(tally.domain, total, 0.2, 0.35) };
};
const facetFix: Record<string, Partial<Record<keyof typeof noFacets, string>>> = JSON.parse(await read("extract/post-facets.json"));
for (const k of Object.keys(facetFix)) if (!series.has(k) && !posts.some((p) => p.title === k)) problems.push(`extract/post-facets.json: "${k}" is neither a series nor a post title`);
const knownFacet: Record<string, (v: string) => boolean> = {
  place: (v) => (v.startsWith("fiction:") ? split(v)[1] in W.universes : split(v)[0] in placeLabel && (!split(v)[1] || split(v)[1] in (subPlaceLabel[split(v)[0]] ?? {}))),
  period: (v) => split(v)[0] in epochLabel && (!split(v)[1] || split(v)[1] in (epochSubs[split(v)[0]] ?? {})),
  about: (v) => !!bySlug.get(v)?.work && ["screen", "game", "novel"].includes(subKind(bySlug.get(v)!)),
  domain: (v) => split(v)[0] in domainLabel && (!split(v)[1] || split(v)[1] in fieldLabel[split(v)[0]]),
};
for (const [k, f] of Object.entries(facetFix)) for (const [d, vs] of Object.entries(f)) for (const v of vs.split(" ").filter(Boolean)) if (!knownFacet[d]?.(v)) problems.push(`extract/post-facets.json: "${k}": unknown ${d} "${v}"`);
for (const [k, f] of Object.entries(facetFix)) if (f.period && f.place && f.place.split(" ").every((v) => v.startsWith("fiction"))) problems.push(`extract/post-facets.json: "${k}": a post set only in a fictional world takes no period`);
for (const p of posts) if (!seriesOf.has(p.id) && !facetFix[p.title]) problems.push(`extract/post-facets.json: "${p.title}" is not classified`);
for (const [name] of seriesList) if (!facetFix[name]) problems.push(`extract/post-facets.json: series "${name}" is not classified`);
const facetMemo = new Map<string, typeof noFacets>();
const facetsFor = (key: string, ids: number[]) => facetMemo.get(key) ?? facetMemo.set(key, { ...facetsOf(ids), ...Object.fromEntries(Object.entries(facetFix[key] ?? {}).map(([k, v]) => [k, v.split(" ").filter(Boolean)])) }).get(key)!;
const seriesFacets = (name: string) => facetsFor(name, series.get(name)!.map((p) => p.id));
const postFacets = (p: Post) => (seriesOf.has(p.id) ? seriesFacets(seriesOf.get(p.id)!) : facetFix[p.title] || !minor(p) ? facetsFor(p.title, [p.id]) : noFacets);
const withTops = (vs: string[]) => [...new Set(vs.flatMap((v) => [split(v)[0], v]))].join(" ");
const facetData = (f: typeof noFacets) => `data-place="${withTops(f.place)}" data-period="${withTops(f.period)}" data-domain="${withTops(f.domain)}" data-on="${[...new Set(f.about.map((v) => subKind(bySlug.get(v)!)))].join(" ")}"`;
const aboutLabel: Record<string, string> = { screen: "About film and TV", game: "About games", novel: "About novels" };
const facetPills = (f: typeof noFacets) => [
  ...[...new Set(f.about.map((v) => subKind(bySlug.get(v)!)))].map((g) => pill(`articles.html?on=${g}`, aboutLabel[g]!, "k k-about")),
  ...f.place.map((v) => (v.startsWith("fiction:") ? pill(`articles.html?place=${v}`, esc(W.universes[split(v)[1]!]), "k k-pin") : placePill("articles.html", v, f.period))),
  ...f.period.map((v) => periodPill("articles.html", v, f.place.find((x) => x === "roman" || x === "greek"))),
  ...f.domain.map((v) => domainPill("articles.html", v)),
];
const placeItems = Object.entries(placeLabel).map(([k, l]): [string, string, [string, string][]?] => [k, l, k === "fiction" ? Object.entries(W.universes) : subPlaceLabel[k] && Object.entries(subPlaceLabel[k])]);
const periodItems = Object.entries(epochLabel).map(([k, l]): [string, string, [string, string][]?] => [k, l, epochSubs[k] && Object.entries(epochSubs[k])]);
const subjectItems = [["military", "Military"], ["politics", "Politics and law"], ["society", "Economy and society"], ["religion", "Religion"], ["scholarship", "Scholarship and method"]].map(([k, l]): [string, string, [string, string][]] => [k, l, Object.entries(fieldLabel[k])]);
const present = (items: [string, string, [string, string][]?][], used: Set<string>) => items.filter(([k]) => used.has(k)).map(([k, l, subs]): [string, string, [string, string][]?] => [k, l, subs?.filter(([s]) => used.has(`${k}:${s}`))]).map(([k, l, subs]): [string, string, [string, string][]?] => (subs?.length ? [k, l, subs] : [k, l]));
const usedFacets = (key: keyof typeof noFacets) => new Set([...posts.map(postFacets), ...seriesList.map(([name]) => seriesFacets(name))].flatMap((f) => withTops(f[key]).split(" ")));
const aboutShards = Map.groupBy(W.all.filter((e) => !e.post && !e.parts), (e) => e.slug[0]);
await mkdir(new URL("a/", out), { recursive: true });
for (const [key, es] of aboutShards) await writeFile(new URL(`a/${key}.json`, out), JSON.stringify(Object.fromEntries(es.map((e) => [e.slug, [...e.posts]]))));
const postItem = (p: Post) => {
  const subj = minor(p) ? [] : (subjectsOf.get(p.id) ?? []).filter(([, n]) => n >= 3).slice(0, 4);
  return `<li data-type=${typeOf(p)} data-d=${p.date.slice(0, 10)} data-y=${p.date.slice(0, 4)} data-k="${esc(norm(tkey(p)))}" data-g="${esc(subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other")}" ${facetData(postFacets(p))}><a href="${postHref(p.id)}" data-id=${p.id}>${esc(p.title.replace(/\s+/g, " "))}</a> <span class=meta>${day(p.date)}</span>${subj.length ? `<p>${subj.map(([c]) => `<a href="${c.slug}.html">${esc(c.title)}</a>`).join("&nbsp;· ")}</p>` : ""}</li>`;
};
const tkey = (p: Post) => plain(p.title).replace(/^\W+/, "");
const serTopic = (ps: Post[]) => { const c = new Map<string, number>(); for (const p of ps) { const g = subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other"; c.set(g, (c.get(g) ?? 0) + 1); } return [...c].sort((x, y) => y[1] - x[1])[0][0]; };
const serItems = seriesList.toSorted((a, b) => a[1][0].date.localeCompare(b[1][0].date)).toReversed().map(([name, ps]) => seriesItem(name, ps, `data-type=series data-d=${ps[0].date.slice(0, 10)} data-y=${ps[0].date.slice(0, 4)} data-k="${esc(norm(name.replace(/^\W+/, "")))}" data-g="${esc(serTopic(ps))}" ${facetData(seriesFacets(name))} data-ids="${ps.map((p) => p.id).join(" ")}" `)).join("");
const artTypes = [["essay", "Essays"], ["series", "Series"], ["fireside", "Fireside"], ["short", "Short"], ["guest", "Guest"]] as const;
type MenuItem = readonly [string, string, (readonly [string, string])[]?];
const icon = (d: string, dots = "") => `<svg viewBox="0 0 16 16" width=16 height=16 aria-hidden=true><path d="${d}" fill=none stroke=currentColor stroke-width=1.3 stroke-linecap=round stroke-linejoin=round />${dots}</svg>`;
const pip = (x: number, y: number, r = 0.9) => `<circle cx=${x} cy=${y} r=${r} fill=currentColor />`;
const icons: Record<string, string> = {
  start: icon("M4 14V2.5M4 3h8l-2 2.75 2 2.75H4"),
  posts: icon("M3 4h10M3 8h10M3 12h6"),
  book: icon("M2.5 3h3v10h-3zM5.5 5h3v8h-3zM9.4 4.3l2.7-.8 2.4 8.7-2.7.8z"),
  overview: icon("M4 2h5.5L12.5 5v9H4zM9.5 2v3h3M6 8h4.5M6 10.5h4.5"),
  Sort: icon("M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5"),
  Group: icon("M2.5 3.5h11M5 6.5h8.5M5 9.5h8.5M2.5 12.5h11"),
  entries: icon("M2.5 2.5H7V7H2.5zM9 2.5h4.5V7H9zM2.5 9H7v4.5H2.5zM9 9h4.5v4.5H9z"),
  browse: icon("M3 2v11.5h3M3 5.5h3M3 9.5h3M8.5 5.5h5M8.5 9.5h5M8.5 13.5h5"),
  about: icon("M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 7.5V11M8 5.2v.1"),
  contribute: icon("M2.5 13.5l.7-3L11 2.7l2.3 2.3-7.8 7.8zM9.5 4.2l2.3 2.3"),
  dice: icon("M4.5 2h7A2.5 2.5 0 0 1 14 4.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 2 11.5v-7A2.5 2.5 0 0 1 4.5 2z", pip(5.4, 5.4) + pip(10.6, 5.4) + pip(8, 8) + pip(5.4, 10.6) + pip(10.6, 10.6)),
  timeline: icon("M4 3.5h8A1.5 1.5 0 0 1 13.5 5v7A1.5 1.5 0 0 1 12 13.5H4A1.5 1.5 0 0 1 2.5 12V5A1.5 1.5 0 0 1 4 3.5zM2.5 6.5h11M5.5 2v3M10.5 2v3"),
  glass: icon("M4.5 2h7c0 4-1 6-3.5 6S4.5 6 4.5 2zM8 8v5.5M5.5 13.5h5"),
  Type: icon("M2.5 2.5h5l6 6-5 5-6-6z", pip(5.3, 5.3)),
  Place: icon("M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14z", pip(8, 6.5, 1.3)),
  Period: icon("M4 2h8M4 14h8M4.5 2c0 3 3.5 4 3.5 6s-3.5 3-3.5 6M11.5 2c0 3-3.5 4-3.5 6s3.5 3 3.5 6"),
  Subject: icon("M8 4.2C6.5 3 4.5 2.8 2.5 3v9.5c2-.2 4 0 5.5 1.2 1.5-1.2 3.5-1.4 5.5-1.2V3c-2-.2-4 0-5.5 1.2zM8 4.2v9.5"),
  About: icon("M2.5 4h11v8h-11zM6.5 6.2v3.6l3.2-1.8z"),
  cat: icon("M3 2.5l2.5 2.5h5L13 2.5V9A5 5 0 0 1 3 9z", pip(6.2, 8.6, 0.7) + pip(9.8, 8.6, 0.7)),
};
const menu = (key: string, label: string, items: readonly MenuItem[]) => items.length === 1 ? `<label class="dd tog" data-dim=${key}><span class=box><input type=checkbox value=${items[0][0]}> <span class=l>${items[0][1]}</span><span class=n hidden></span></span></label>` : `<details class=dd data-dim=${key}><summary>${icons[label] ?? ""}<span class=lab>${label}</span><span class=one></span><span class=picked></span></summary><div class=ddm>${items.map(([v, t, subs]) => `<label><input type=checkbox value=${v}> <span class=l>${t}</span>${subs ? `<button type=button class=exp aria-expanded=false aria-label="Show ${t} by type">▸</button>` : ""} <span class=n></span></label>${subs ? `<div class=subs hidden>${subs.map(([sv, st]) => `<label><input type=checkbox value=${v}:${sv}> <span class=l>${st}</span> <span class=n></span></label>`).join("")}</div>` : ""}`).join("")}</div></details>`;
const option = (name: string, label: string, items: readonly (readonly [string, string, 1?])[], start: string) => `<details class="dd arr" data-opt=${name} data-start="${start}"><summary>${icons[label] ?? ""}<i>${label}</i><span class=cur></span></summary><div class=ddm>${items.map(([k, l, up]) => `<button type=button data-v="${k}"${up ? " data-up=1" : ""}>${l[0].toUpperCase()}${l.slice(1)}</button>`).join("")}</div></details>`;
const iconCard = (big: string, small: string, name: string, use: string) => `<li><span class=big>${big}</span><span><b>${name}</b><br><span class=meta>${use}</span></span><span class="meta facts">${small}</span></li>`;
const maskCard = (cls: string, name: string, use: string, label = name) => iconCard(`<span class="${cls}"></span>`, `<a class=tag><span class="${cls}">${label}</span></a>`, name, use);
const svgCard = (svg: string, name: string, use: string) => iconCard(svg, "", name, use);
const iconSheet: [string, string[]][] = [
  ["Tags: type of entry", [
    maskCard("k k-topic", "Topic", "Entry type tag"),
    maskCard("k k-person", "Person", "Entry type tag"),
    maskCard("k k-place", "Place, people, state", "Entry type tag for places, peoples and states", "Place"),
    maskCard("k k-institution", "Institution", "Entry type tag for institutions"),
    maskCard("k k-event", "Event", "Entry type tag"),
    maskCard("k k-term", "Term", "Entry type tag, also Latin term, Greek term"),
    maskCard("k k-work", "Work", "Entry type tag for books, films, games"),
    maskCard("k k-thing", "Thing", "Entry type tag for objects and other things"),
    maskCard("k k-fiction", "Fictional", "Extra tag on fictional people, places, events"),
  ]],
  ["Tags: posts", [
    maskCard("k k-post", "Post type", "First tag of a post or series", "Essay"),
    maskCard("k k-about", "About", "Post about a film, game or novel", "About film and TV"),
  ]],
  ["Tags: place", [maskCard("k k-pin", "Place", "Any place tag, real or fictional", "Roman world")]],
  ["Tags: period", [
    maskCard("w w-greek", "Greek periods", "Archaic and Classical Greece, Hellenistic, Antiquity on a Greek subject", "Hellenistic"),
    maskCard("w w-roman", "Roman periods", "Roman Republic, Roman Empire, Late Antiquity, Antiquity on a Roman subject", "Roman Republic"),
    maskCard("w w-other", "Antiquity elsewhere", "Prehistory and Antiquity outside Greece and Rome", "Antiquity"),
    maskCard("w w-medieval", "Middle Ages", "Early, High and Late Middle Ages", "Middle Ages"),
    maskCard("w w-modern", "Modern", "Early modern to today", "Modern"),
  ]],
  ["Tags: subject", [
    maskCard("k k-s-military", "Military", "Every military subject", "Tactics and battle"),
    maskCard("k k-s-politics", "Political and legal", "Every political subject", "Law and courts"),
    maskCard("k k-s-society", "Economic and social", "Every economic or social subject", "Farming"),
    maskCard("k k-s-religion", "Religious", "Every religious subject", "Gods and myths"),
    maskCard("k k-s-scholarship", "Scholarly", "Every scholarly subject", "Method and theory"),
  ]],
  ["Filters", ["Type", "Place", "Period", "Subject", "About", "Sort", "Group"].map((k) => svgCard(icons[k]!, k, "Filter menu on All posts, All entries, Bibliography, Browse"))],
  ["Navigation", [
    svgCard(icons.start!, "Start here", "Menu and home"),
    svgCard(icons.posts!, "All posts", "Menu and home"),
    svgCard(icons.timeline!, "Timeline", "Menu and home"),
    svgCard(icons.book!, "Bibliography", "Menu and home"),
    svgCard(icons.entries!, "All entries", "Menu and home"),
    svgCard(icons.overview!, "Overviews", "Menu and home"),
    svgCard(icons.browse!, "Browse", "Menu and home"),
    svgCard(icons.about!, "About", "Menu and home"),
    svgCard(icons.contribute!, "Contribute", "Menu and home"),
    svgCard(icons.dice!, "Random entry, Random post", "Menu and home"),
    svgCard(icons.glass!, "Clausewitz drinking game", "Menu and home"),
    svgCard(icons.cat!, "Cats", "Menu and home"),
    svgCard(glass, "Search", "Search field"),
  ]],
];
await writeFile(
  new URL("icons.html", out),
  shell("Icons · ACOUPedia", `<h1>Icons</h1><style>.icons{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(19rem,1fr));gap:var(--s-3)}.icons li{display:grid;grid-template-columns:3rem 1fr;gap:var(--s-1) var(--s-3);align-items:center;padding:var(--s-3);border:1px solid var(--line);border-radius:8px}.icons .big{font-size:2rem;line-height:1}.icons .big svg{width:2.3rem;height:2.3rem}.icons .big .k::before,.icons .big .w::before{margin:0}.icons .big .k{color:var(--k)}.icons .facts{grid-column:2;margin:0}.icons li>span{min-width:0}.icons .meta{white-space:normal}</style>${iconSheet.map(([t, cards]) => `<h2>${t}</h2><ul class=icons>${cards.join("")}</ul>`).join("")}`, "icons.html"),
);
const gctl = `<span class="meta gctl">· <button type=button></button></span>`;
const artDefault = years.toReversed().map((y) => `<h2>${y}</h2><ul class=plist>${posts.filter((p) => p.date.startsWith(y)).toReversed().map(postItem).join("")}</ul>`).join("");
await writeFile(
  new URL("articles.html", out),
  shell(
    "All posts · ACOUPedia",
    `<header class="hero page"><h1>All posts</h1><p class=refintro>Every post on the blog since 2019.</p></header>
<div class=lw><div class=refbar><input class=psearch type=search placeholder="Search post titles" aria-label="Search post titles" autocomplete=off><div class=fcol><div class=frow>${menu("t", "Type", artTypes)}${menu("place", "Place", present(placeItems, usedFacets("place")))}${menu("period", "Period", present(periodItems, usedFacets("period")))}${menu("domain", "Subject", present(subjectItems, usedFacets("domain")))}${menu("on", "About", [["screen", "Film and TV"], ["game", "Games"], ["novel", "Novels"]])}${option("group", "Group", [["", "none"], ["y", "year"], ["g", "topic"]], "y")}<span class=tags></span></div></div>${option("sort", "Sort", [["d", "newest"], ["d", "oldest", 1], ["a", "A → Z"], ["a", "Z → A", 1]], "d")}<p class=status><span class="meta count"></span>${gctl}</p></div>
<section class=artlist data-topics="${esc(JSON.stringify([...sections, "Other"]))}">${artDefault}</section><ul class=serpool hidden>${serItems}</ul></div>`,
    "articles.html",
  ),
);

await writeFile(new URL("posts.json", out), JSON.stringify(Object.fromEntries(posts.map((p) => [p.id, [p.title.replace(/\s+/g, " "), excerpt(p), "", [new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), guests[p.id] && `guest post by ${guests[p.id]}`].filter(Boolean).join(" · "), p.link]]))));
const pos = (d: string) => {
  const y = +d.slice(0, 4);
  return ((Date.parse(d) - Date.UTC(y, 0, 1)) / (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1))) * 100;
};
const dot = (p: Post, cls: string) => `<a class="${cls}" href="${postHref(p.id)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}" style="left:${pos(p.date).toFixed(2)}%"></a>`;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grid = months.map((_, i) => `<i style="left:${((i / 12) * 100).toFixed(2)}%"></i>`).join("");
const vdot = (p: Post) => `<a class="d${seriesOf.has(p.id) ? " s" : minor(p) ? " o" : ""}" href="${postHref(p.id)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}"></a>`;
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
    const essays = ps.filter((p) => !seriesOf.has(p.id) && !minor(p));
    const shorts = ps.filter((p) => !seriesOf.has(p.id) && minor(p));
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
  new URL("timeline.html", out),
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
const byDate = (hits: Hit[]) => [...hits].sort((x, y) => (refPosts[x.post]?.[1] ?? "").localeCompare(refPosts[y.post]?.[1] ?? ""));
type RefEntry = { id: string; head: string; meta: string; page?: string; hits: Hit[]; data: Record<string, string | number> };
const refEntry = (e: RefEntry, i: number) => `<div class=post id="${e.id}" data-i=${i} ${Object.entries(e.data).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ")}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${e.head}</span>${e.page ? pageLink(e.page) : ""} <span class=meta>${e.meta}</span><ul hidden></ul></div>`;
const media: [string, string, string][] = [["book", "Books", "book"], ["article", "Articles", "article"], ["blog", "Blog posts", "blog post"], ["podcast", "Podcasts", "podcast"], ["video", "Videos", "video"], ["website", "Websites", "website"], ["ancient", "Ancient & medieval sources", "source"], ["document", "Official documents", "document"], ["speech", "Speeches & letters", "speech"], ["art", "Music & visual works", "work"], ["fiction", "Novels", "novel"], ["play", "Plays", "play"], ["poem", "Poems", "poem"], ["film", "Films", "film"], ["tv", "TV", "TV"], ["game", "Games", "game"], ["other", "Other", "other"]];
const mediumAt = new Map(media.map(([k], i) => [k, i]));
for (const k of Object.keys(workSubjects)) if (!ref.works.some((w) => w.key === k)) problems.push(`extract/work-subjects.json: "${k}" is not a work`);
const authorPage = new Map(W.all.filter((e) => e.cited).flatMap((e) => [...e.forms, ...e.aka].map((f) => [slugify(f), e.slug] as const)));
const works: RefEntry[] = ref.works.map((w) => {
  const n = postCount(w), au = w.by ?? "";
  const names = namesOf(w.by, authors).map((x) => { const ap = authorPage.get(slugify(x)); return ap ? `<a href=${ap}.html>${esc(x)}</a>` : esc(x); }).join(", ");
  return { id: "w-" + slugify(w.key), head: `<i>${esc(w.title)}</i>`, hits: w.hits,
    meta: `<span class=kindl>${media[mediumAt.get(w.medium) ?? media.length - 1][2]} · </span>` + [[names, w.year].filter(Boolean).join(", "), plural(n, "post"), w.recommended ? "<span class=star aria-label=recommended><span>recommended</span></span>" : ""].filter(Boolean).join("&nbsp;· "),
    page: `${ofWork.get(w)!.slug}.html`,
    data: { n, a: norm(w.title.replace(/^(the|a|an) /i, "")), t: mediumAt.has(w.medium) ? w.medium : "other", pl: withTops([whereOf(ofWork.get(w)!)[0]].filter(Boolean)), x: withTops([whereOf(ofWork.get(w)!)[1]].filter(Boolean)), j: (workSubjects[w.key] ?? []).join(" "), f: w.recommended ? 1 : 0, by: namesOf(w.by, authors).join("|"), p: [...new Set(w.hits.map((h) => h.post))].join(" "), s: norm(`${w.title} ${au} ${w.year ?? ""}`) } };
});
const sorts = [["n", "most cited"], ["n", "least cited", 1], ["a", "A → Z"], ["a", "Z → A", 1]] as const;
const refDims: { key: string; label: string; items: [string, string, [string, string][]?][]; group?: boolean }[] = [
  { key: "t", label: "Type", items: media.map(([k, l]) => [k, l]), group: true },
  { key: "pl", label: "Place", items: placeItems },
  { key: "x", label: "Period", items: periodItems, group: true },
  { key: "j", label: "Subject", items: Object.entries(domainLabel) },
  { key: "f", label: "Recommended", items: [["1", "Recommended"]] },
].map((d) => ({ ...d, items: present(d.items, new Set(works.flatMap((e) => String(e.data[d.key]).split(" ")))) }));
works.sort((x, y) => String(x.data.a).localeCompare(String(y.data.a)));
await writeFile(new URL("bibliography.json", out), JSON.stringify({
  posts: Object.fromEntries([...new Set(works.flatMap((e) => e.hits.map((h) => h.post)))].map((id) => [id, refPosts[id]])),
  hits: works.map((e) => byDate(e.hits).reverse().map((h) => [h.post, h.quote, h.ref && !h.quote.includes(h.ref) ? h.ref : "", ...(h.stance === "recommends" ? [1] : [])])),
}));
await writeFile(new URL("bibliography.html", out), shell("Bibliography · ACOUPedia", `<header class="hero page"><h1>Bibliography</h1><p class=refintro>Every book, article, ancient source, film and game cited.</p></header>
<div class=lw><div class=refbar><input class=psearch type=search placeholder="Search the bibliography" aria-label="Search the bibliography" autocomplete=off><div class=fcol><div class=frow>${refDims.map((d) => menu(d.key, d.label, d.items)).join("")}${option("group", "Group", [["", "none"], ...refDims.filter((d) => d.group).map((d) => [d.key, d.label.toLowerCase()] as const), ["by", "author"]], "t")}<span class=tags></span></div></div>${option("sort", "Sort", sorts, "a")}<p class=status><span class="meta count"></span>${gctl}</p></div>
<section class="mentions reflist" data-g=t>${refDims[0].items.map(([k, l]) => `<h2>${l}</h2>` + works.flatMap((e, i) => (e.data.t === k ? [refEntry(e, i)] : [])).join("\n")).join("")}</section></div>`, "bibliography.html"));

const formRe = (e: Entity) => new RegExp(`(?<![\\p{L}])(?:${e.forms.toSorted((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[\\p{L}]*`, "giu");
const quotes = (e: Entity, seen: Set<Entity>) => {
  const re = formRe(e);
  const groups = [...Map.groupBy(e.hits.filter((h) => postById.has(h.post)), (h) => h.post)].sort((a, b) => postById.get(b[0])!.date.localeCompare(postById.get(a[0])!.date));
  if (!groups.length) return "";
  return `<h2 id=in-the-posts>In the posts</h2><ul class=quotes>${groups.map(([id, hs]) => {
    const p = postById.get(id)!;
    return `<li><p class=qpost><a href="${postHref(id)}">${esc(ofPost.get(id)!.title)}</a> <span class=meta>${p.date.slice(0, 4)}${guests[id] ? ` · guest post by ${esc(guests[id])}` : ""}${hs.some((h) => h.stance === "recommends") ? " · recommended here" : ""}</span></p>${hs.map((h) => `<p>“${linkify(bold(h.quote.replace(/[“"]([^”"]*)[”"]/g, "‘$1’"), re), e, seen)}”&nbsp;<a class=go href="${esc(jumpLink(p.link, h.quote))}" aria-label="Read in context"></a></p>`).join("")}</li>`;
  }).join("")}</ul>`;
};
const bibGroups: [string, (medium: string) => boolean][] = [["Ancient and medieval sources", (m) => m === "ancient"], ["Books and articles", (m) => m === "book" || m === "article"], ["Other works", () => true]];
const surname = (w: Entity) => { const name = namesOf(w.work!.by, authors)[0] ?? w.title.replace(/^(?:the|an?) /i, ""); return w.work!.medium === "ancient" ? name : name.split(" ").pop()!; };
const bibliography = (label: string, works: Entity[], owner?: Entity) => {
  if (!works.length) return "";
  const mine = new Set(owner ? [...owner.forms, ...owner.aka].map(slugify) : []);
  const entry = (w: Entity) => {
    const names = namesOf(w.work!.by, authors).filter((x) => !mine.has(slugify(x))).map((x) => { const page = authorPage.get(slugify(x)); return page ? `<a class=au href=${page}.html>${esc(x)}</a>` : esc(x); }).join(", ");
    const article = w.work!.medium === "article", title = article ? link(w).replace("<i>", "“").replace("</i>", "”") : link(w);
    const kind = article || w.work!.medium === "book" || w.work!.medium === "ancient" ? "" : media[mediumAt.get(w.work!.medium) ?? media.length - 1][2];
    return `<li>${names && !owner ? `${names}, ` : ""}${title}${w.work!.year ? ` (${w.work!.year})` : ""}${names && owner ? `, with ${names}` : ""}${kind ? `&nbsp;<span class=meta>${kind}</span>` : ""}</li>`;
  };
  const sorted = [...works].sort((a, b) => (owner ? 0 : surname(a).localeCompare(surname(b), "en", { sensitivity: "base" })) || (a.work!.year ?? 0) - (b.work!.year ?? 0) || byName(a, b));
  const groupOf = (w: Entity) => bibGroups.findIndex(([, test]) => test(w.work!.medium));
  const groups = bibGroups.map(([name], g) => [name, sorted.filter((w) => groupOf(w) === g)] as const).filter(([, ws]) => ws.length);
  return `<h2>${label}</h2>` + groups.map(([name, ws]) => `${groups.length > 1 ? `<p class="meta bibh">${name}</p>` : ""}<ul class=bib>${ws.map(entry).join("")}</ul>`).join("");
};
const byName = (a: Entity, b: Entity) => a.title.localeCompare(b.title, "en", { sensitivity: "base" });
for (const e of W.all) {
  if (e.article || e.post || e.parts) continue;
  const seen = new Set<Entity>();
  const origin = e.from ? workByTitle.get(slugify(e.from)) : undefined;
  const works = e.cited ?? [];
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<h1>${tname(e)}</h1>${also(e)}${portrait(e)}<p class="meta facts">${facts(e)}</p>${summary(linkify(ownWorks(esc(e.gloss), e), e, seen).replace("A Collection of Unmitigated Pedantry", blog))}${origin ? `<p class=lead>From ${link(origin)}.</p>` : ""}
<section class=related>${quotes(e, seen)}${bibliography("Works cited on the blog", works, e)}${block("See also", e.related, "see-also")}${LF}</section>`)]);
}

const typeLabel: Record<string, string> = { essay: "Essay", series: "Series part", fireside: "Fireside", short: "Short post", guest: "Guest post" };
const postGroups: [string, string[]][] = [["Fiction", ["fiction"]], ["People", ["figure"]], ["Authors, artists and scholars", ["author"]], ["Peoples and states", ["state"]], ["Places", ["place"]], ["Institutions", ["institution"]], ["Wars and events", ["event"]], ["Gods, myths and literary figures", ["myth"]], ["Weapons, vehicles and ships", ["thing"]], ["Terms", ["term"]], ["Works cited", ["work"]], ["Other", ["topic", "other", "cat"]]];
for (const e of W.all) {
  if (!e.post) continue;
  const p = e.post, name = seriesOf.get(p.id), parts = name ? series.get(name)! : [], i = parts.indexOf(p);
  const topics = (subjectsOf.get(p.id) ?? []).filter(([, n]) => n >= 3).slice(0, 10).map(([c]) => ofArticle.get(c.slug)!);
  const here = (W.inPost.get(p.id) ?? []).filter((x) => !topics.includes(x)).sort(byName);
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<h1>${esc(e.title)}</h1><p class="meta facts">${factLine([pill(`articles.html?type=${typeOf(p)}`, typeLabel[typeOf(p)], "k k-post"), ...facetPills(postFacets(p))], [day(p.date), guests[p.id] && `by ${esc(guests[p.id])}`])}</p>${name ? `<p class=lead>Part of the series <a href="${serHref(name)}"><em>${esc(name)}</em></a>: ${parts.map((q, n) => (q === p ? `<b>${esc(part(q.title, name) || String(n + 1))}</b>` : `<a href="${postHref(q.id)}">${esc(part(q.title, name) || String(n + 1))}</a>`)).join(", ")}</p>` : ""}
<blockquote class=excerpt>${esc(e.gloss)}</blockquote><p class=out><a href="${esc(p.link)}" data-id=${p.id}>Read the post on A Collection of Unmitigated Pedantry</a></p>
<section class=related>${block("Overviews", topics)}${postGroups.map(([label, kinds]) => (label === "Works cited" ? bibliography : block)(label, here.filter((x) => kinds.includes(x.universe ? "fiction" : x.kind)))).join("")}${LF}</section>`)]);
}

for (const e of W.all) {
  if (!e.parts) continue;
  const n = new Map<Entity, number>();
  for (const p of e.parts) for (const x of W.inPost.get(p.id) ?? []) if (!x.work) n.set(x, (n.get(x) ?? 0) + 1);
  const top = [...n].filter(([, k]) => k >= Math.min(2, e.parts!.length)).sort((a, b) => b[1] - a[1] || b[0].posts.size - a[0].posts.size).slice(0, 48).map(([x]) => x);
  const cited = [...new Set(e.parts.flatMap((p) => W.inPost.get(p.id) ?? []))].filter((x) => x.kind === "work" && !x.universe);
  pending.push([e, shell(`${e.title} · ACOUPedia`, `<h1><em>${esc(e.title)}</em></h1>${also(e)}<p class="meta facts">${factLine([pill("articles.html?type=series", "Series", "k k-post"), ...facetPills(seriesFacets(e.title))], [span(e)])}</p>${summary(esc(e.gloss))}
<ol class=partlist>${e.parts.map((p) => `<li><a href="${postHref(p.id)}" data-id=${p.id}>${esc(ofPost.get(p.id)!.title)}</a> <span class=meta>${day(p.date)}</span></li>`).join("")}</ol>
<section class=related>${block("Overviews", top.filter((x) => x.article))}${block("Recurring names and terms", top.filter((x) => !x.article).sort(byName))}${bibliography("Works cited", cited)}${LF}</section>`)]);
}

const more = (e: Entity) => {
  const from = [...(linkedFrom.get(e) ?? [])].filter((o) => o !== e && !e.related.includes(o) && !e.cited?.includes(o)).sort((a, b) => +!!b.article - +!!a.article || b.posts.size - a.posts.size);
  return from.length ? `<h2>Linked from</h2><p class=links>${from.slice(0, 40).map(link).join("&nbsp;· ")}${from.length > 40 ? ` <span class=meta>and ${from.length - 40} more</span>` : ""}</p>` : "";
};
const repo = "https://github.com/s0lness/ACOUPedia";
const css = await read("src/wiki.css");
const drawn = diagrams(css, Object.entries(typeLabel).map(([k, l]) => [k, l.replace(" part", "")]));
for (const [name, svg] of Object.entries(drawn)) await writeFile(new URL(`docs/${name}.svg`, root), `${standalone(svg, css)}\n`);
await writeFile(new URL("about.html", out), shell("About · ACOUPedia", `<header class="hero page"><h1>About</h1><p class=refintro>What ACOUPedia is for, how it works, and the choices behind it.</p></header>
<article>
<p>ACOUPedia is a reader’s companion to ${blog}, the blog where the historian ${bret} has written since 2019 about ancient and medieval warfare, farming, states, and the way films, games and novels treat history. Its posts are long and build on one another.</p>
<p>This site is an encyclopedia of the blog, built like a wiki. Every person, place, term and book the blog mentions has an entry, with the sentences where it appears and a link to each post. The recurring subjects have a longer overview. Use it to look something up and to find which post to read next.</p>
<figure class=diagram>${drawn.organization}</figure>
<p>It is an unofficial fan project, maintained by <a href="https://sylve.org">Sylve Chevet</a> and not affiliated with ${bret}. Anyone can <a href="contribute.html">contribute</a>.</p>
<h2 id=built>How it works</h2>
<p>Posts are fetched from the blog’s public feed. For each post, the people, places, terms and works it mentions were extracted with AI assistance, each with a quote checked word for word against the original text. The overviews were drafted the same way from every sentence mentioning their subject, then edited by the maintainer.</p>
<p>A single script turns all of it into plain HTML pages. There is no database and no server: the pages are static files hosted on Cloudflare Pages, rebuilt whenever the repository changes. The <a href="${repo}" target=_blank rel=noopener>repository</a> explains how to build the site locally.</p>
<h2 id=ai>Why use AI</h2>
<p>The blog holds ${posts.length} posts and about ${(Math.round(posts.reduce((n, p) => n + p.paragraphs.join(" ").split(/\s+/).length, 0) / 1e5) / 10).toLocaleString("en")} million words, roughly twice the length of the seven Harry Potter novels. Indexing every person, place, term and book in it by hand would take a team of volunteers years. AI assistance lets one person deliver a solid first version, which anyone can then correct and improve.</p>
<h2 id=accuracy>Accuracy</h2>
<p>An AI model can invent a fact or misfile an entry, so its output was checked in several rounds before and after publication.</p>
<ul>
<li><b>Quotes.</b> <a href="${repo}/blob/91aeeab530a/src/new-post.ts#L51" target=_blank rel=noopener>A script</a> compares every quoted sentence word for word with the post it comes from, so an invented quote cannot be published.</li>
<li><b>Definitions.</b> Every one-line definition was reread against its quotes, and <a href="${repo}/commit/48f7b067950" target=_blank rel=noopener>911 were corrected</a>.</li>
<li><b>Posts.</b> Each post was read in full twice to file it by place, period and subject. The <a href="${repo}/commit/b8761a41349" target=_blank rel=noopener>first check</a> changed 25 of them and the <a href="${repo}/commit/a59a1794c9a" target=_blank rel=noopener>second read</a> 16 more.</li>
<li><b>Every page.</b> A review of all 8,400 pages in December 2026 reported 136 problems, each verified before <a href="${repo}/commit/0ed96810d8e" target=_blank rel=noopener>it was fixed</a>. The Old Gods of Westeros were typed as a weapon, and 22 books were filed under Religion because their title held the word “Myth”.</li>
<li><b>Wikipedia links.</b> All 820 automatic matches were read one by one and <a href="${repo}/commit/652ff0d1af5" target=_blank rel=noopener>172 rejected</a>: an archaeologist’s name had landed on an American football player.</li>
<li><b>By hand.</b> The maintainer reads the pages and corrects what the checks miss. Every change is in the <a href="${repo}/commits/main" target=_blank rel=noopener>public history</a>.</li>
</ul>
<p>Mistakes certainly remain. Every page ends with a link to report or fix one, and all help is welcome: see <a href="contribute.html">Contribute</a>.</p>
<h2 id=choices>Some choices</h2>
<ul>
<li><b>Only what the blog says.</b> An overview summarizes what ${bret} writes rather than making historical claims of its own. Every factual sentence cites a sentence from the blog, and nothing is added from outside it.</li>
<li><b>Every quote leads back.</b> A sentence shown here links to its post, so the entry is a way into the blog and never a replacement for it.</li>
<li><b>One page per thing.</b> A person, a term or a book gets an entry whether the blog mentions it once or a hundred times. An overview is a longer page on some of them, and it is not a category: Sparta is a state and Hannibal a person, each with an overview.</li>
<li><b>Filed by what it is about.</b> A post is classified by its subject, and what it cites or compares against is left out: a post on the United States that uses Rome as a comparison is filed under the United States.</li>
<li><b>Fiction has no period.</b> Middle-earth and Westeros are places. Nothing set only in a fictional world is given a historical period.</li>
</ul>
<h2 id=classification>The classification</h2>
<p>Entries and posts are filed the same way, by place, period and subject. An entry also has a type, and a post its own type and the work it examines. <a href="browse.html">Browse</a> shows every category with its count.</p>
<figure class="diagram full">${drawn.classification}</figure>
<h2 id=licence>Licence</h2>
<p>The code is under the MIT licence and the overviews under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target=_blank rel=noopener>CC BY-SA 4.0</a>, like Wikipedia’s text. Sentences quoted from the blog remain ${bret}’s.</p>
</article>`));
await writeFile(new URL("contribute.html", out), shell("Contribute · ACOUPedia", `<header class="hero page"><h1>Contribute</h1><p class=refintro>Fix a page, report a mistake or suggest a subject.</p></header>
<article>
<p>Contributions are welcome, and they all go through the <a href="${repo}" target=_blank rel=noopener>public GitHub repository</a>. What the site is and how it is built is on <a href="about.html">About</a>.</p>
<h2 id=fix>Fix a page</h2>
<p>Every page ends with a link to edit it directly on GitHub. Make your changes, describe them, and GitHub turns them into a proposed edit reviewed before going live.</p>
<h2 id=missing>Something is missing</h2>
<p>If a person, place, term or book from the blog has no entry, or a subject deserves an overview, <a href="${repo}/issues/new" target=_blank rel=noopener>open an issue</a> with its name and, if you have one, a link to a post where it appears.</p>
<h2 id=rules>What an overview may say</h2>
<p>Overviews summarize what ${bret} writes on the blog, rather than making independent historical claims. Every factual sentence cites a specific sentence from the blog, and arguments are attributed to him. Nothing is added from outside the blog. The full style guide is <a href="${repo}/blob/main/writing.md" target=_blank rel=noopener>writing.md</a> in the repository.</p>
<h2 id=contact>Contact</h2>
<p>For anything about the site, <a href="${repo}/issues" target=_blank rel=noopener>open an issue on GitHub</a>.</p>
</article>`));
const suggest = (e: Entity) => `<p class="meta suggest">${e.article
  ? `<a href="${repo}/edit/main/pages/${e.slug}.md" target=_blank rel=noopener>Edit this overview on GitHub ›</a>`
  : `<a href="${repo}/issues/new?title=${encodeURIComponent(e.title)}&body=${encodeURIComponent(`Page: ${site}/${e.slug}\n\nWhat is wrong:\n`)}" target=_blank rel=noopener>Report a problem with this page ›</a>`}</p>`;
const indexed = (e: Entity) => !!e.article || !!e.parts;
for (const [e, html] of pending) await writeFile(new URL(`${e.slug}.html`, out), html.replace("<title>", indexed(e) ? "<title>" : `<meta name=robots content="noindex,follow"><title>`).replace(LF, more(e)).replace("</main>", `${suggest(e)}</main>`));
await writeFile(new URL("sitemap.xml", out), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["", "start", "articles", "timeline", "bibliography", "all", "browse", "about", "contribute", ...pending.filter(([e]) => indexed(e)).map(([e]) => e.slug)].map((s) => `<url><loc>${site}/${s}</loc></url>`).join("")}</urlset>`);
await writeFile(new URL("robots.txt", out), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);

const dims: [string, string, [string, string, [string, string][]?][]][] = [
  ["kind", "Type", [["figure", "People", Object.entries(rolePlural).slice(0, 5)], ["author", "Authors, artists and scholars", Object.entries(rolePlural).slice(5)], ["state", "Peoples and states", Object.entries(subtypeLabel.state)], ["place", "Places"], ["institution", "Institutions"], ["event", "Wars and events", Object.entries(subtypeLabel.event)], ["myth", "Gods, myths and fictional characters", Object.entries(subtypeLabel.myth)], ["thing", "Weapons, vehicles and ships"], ["term", "Terms", [...langLists.map((l): [string, string] => [slugify(l.title.slice(0, -langSuffix.length)), l.title.slice(0, -langSuffix.length)]), ["foreign", "Other languages"], ["coined", "Coined by Devereaux"]]], ["work", "Works", [["book", "Books"], ["ancient", "Ancient and medieval sources"], ["article", "Articles"], ["game", "Games"], ["screen", "Films and TV"], ["novel", "Novels, plays and poems"], ["blog", "Blog posts"], ["podcast", "Podcasts"], ["video", "Videos"], ["website", "Websites"], ["document", "Laws, treaties and official documents"], ["speech", "Speeches and letters"], ["art", "Music and visual works"]]], ["topic", "Topics"], ["cat", "Cats"]]],
  ["place", "Place", placeItems],
  ["period", "Period", periodItems],
  ["domain", "Subject", subjectItems],
];
const tally = new Map<string, number>();
for (const r of indexRows) {
  if (r[2] === "post" || r[2] === "series") continue;
  for (const k of [`kind=${r[2]}`, r[9] && `kind=${r[2]}:${r[9]}`, ...[["place", r[5]], ["period", r[10]]].flatMap(([d, v]) => (v ? [...new Set([`${d}=${split(v)[0]}`, `${d}=${v}`])] : [])), ...r[6].split(" ").filter(Boolean).map((d) => `domain=${d}`)]) if (k) tally.set(k, (tally.get(k) ?? 0) + 1);
}
const leaf = (q: string, label: string) => `<li><a href="all.html?${q}">${esc(label)}</a>&nbsp;<span class=n>${(tally.get(q) ?? 0).toLocaleString("en")}</span>`;
await writeFile(new URL("browse.html", out), shell("Browse · ACOUPedia", `<header class="hero page"><h1>Browse</h1><p class=refintro>Every entry is filed four ways: by type, by place, by period and by subject. Pick a branch to open it in <a href=all.html>All entries</a>, where the four can be combined.</p></header>
<div class=tree>${dims.map(([dim, name, values]) => `<section><h2>${icons[name] ?? ""}${name}</h2><ul>${values.filter(([v]) => tally.has(`${dim}=${v}`)).map(([v, label, kids]) => `${leaf(`${dim}=${v}`, label)}${kids?.some(([k]) => tally.has(`${dim}=${v}:${k}`)) ? `<ul>${kids.filter(([k]) => tally.has(`${dim}=${v}:${k}`)).map(([k, l]) => `${leaf(`${dim}=${v}:${k}`, l)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul></section>`).join("")}</div>`, "browse.html"));
await writeFile(new URL("all.html", out), shell("All entries · ACOUPedia", `<header class="hero page"><h1>All entries</h1><p class=refintro>Every person, place, term and work in the encyclopedia.</p></header>
<div class="browse lw"><div class=refbar><input class=psearch type=search placeholder="Filter entries" aria-label="Filter entries" autocomplete=off><div class=fcol><div class=frow>${dims.map(([key, label, items]) => menu(key, label, items)).join("")}<span class=tags></span></div></div>${option("sort", "Sort", sorts, "n")}<p class=status><span class="meta count"></span></p></div><ul class="pages blist"></ul><button type=button class=more hidden>Show more</button></div>`, "all.html"));

await writeFile(new URL("404.html", out), shell("Nothing there · ACOUPedia", `<h1>Oops, there’s nothing there</h1><p class=summary><i lang=la>Apparent rari nantes in gurgite vasto</i><br><span class=sum>Virgil, <a href=aeneid.html><i>Aeneid</i></a> 1.118</span></p>`).replace("<meta charset=utf-8>", "<meta charset=utf-8><base href=/><meta name=robots content=noindex>"));

const most = (kinds: string[]) => W.all.filter((e) => kinds.includes(e.universe ? "fiction" : e.kind)).sort((a, b) => b.posts.size - a.posts.size).slice(0, 8);
await writeFile(new URL("random.html", out), shell("Random entry · ACOUPedia", `<header class="hero page" data-random><h1>Random entry</h1><p class=refintro>Picking an entry. Without JavaScript, <a href=all.html>browse all entries</a>.</p></header>`, "random.html"));
await writeFile(new URL("random-post.html", out), shell("Random post · ACOUPedia", `<header class="hero page" data-random=post><h1>Random post</h1><p class=refintro>Picking a post. Without JavaScript, <a href=articles.html>browse all posts</a>.</p></header>`, "random-post.html"));
const card = ([href, ic, t, d]: string[]) => `<a href="${href}"><b>${ic}${t}</b><span>${d}</span></a>`;
await writeFile(new URL("overviews.html", out), shell("Overviews · ACOUPedia", `<header class="hero page"><h1>Overviews</h1><p class=refintro>Everything the blog says about a subject, gathered from all its posts into one page and cited sentence by sentence.</p></header>
<div class=ovw><nav class=jump aria-label="On this page">${sections.filter((g) => byGroup.has(g)).map((g) => `<a href="#${slugify(g)}">${esc(g)} <span class=n>${byGroup.get(g)!.length}</span></a>`).join("")}</nav>
${sections.filter((g) => byGroup.has(g)).map((g) => `<h2 class=sub id=${slugify(g)}>${esc(g)}</h2><ul class="pages two">${byGroup.get(g)!.map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a> <span class=meta>${plural(ofArticle.get(c.slug)!.posts.size, "post")}</span><p>${esc(c.summary)}</p></li>`).join("")}</ul>`).join("")}</div>`, "overviews.html"));
await writeFile(new URL("index.html", out), shell("ACOUPedia", `<div class=home><header class=hero><h1><b>ACOUP</b>edia</h1>
<p class=summary>An encyclopedia of ${blog}, the blog of ${bret}. An unofficial fan tribute, not affiliated with or endorsed by him, built with the help of artificial intelligence and edited by <a href="https://sylve.org">Sylve Chevet</a>.</p></header>
<h2>The blog</h2><nav class="cards blog">${[
  ["start.html", icons.start, "Start here", "Great posts to start with ACOUP."],
  ["articles.html", icons.posts, "All posts", `All ${posts.length} posts and the ${seriesList.length} multi-part series.`],
  ["timeline.html", icons.timeline, "Timeline", "Every post since 2019 on one chart."],
  ["bibliography.html", icons.book, "Bibliography", "Every book, article, ancient source, film and game cited."],
].map(card).join("")}</nav>
<h2>Encyclopedia</h2><nav class=cards>${[
  ["all.html", icons.entries, "All entries", "Browse and filter every person, place, event, term and work mentioned on the blog."],
  ["overviews.html", icons.overview, "Overviews", `Sparta, logistics, the Fremen Mirage: ${built.length} subjects, each with everything the blog says about it on one page.`],
  ["browse.html", icons.browse, "Browse", "The whole classification on one page: every type, place, period and subject with its count, from Roman rulers to naval warfare."],
].map(card).join("")}</nav>
<h2>The project</h2><nav class=cards>${[
  ["about.html", icons.about, "About", "What ACOUPedia is for, how it works, and the choices behind it."],
  ["contribute.html", icons.contribute, "Contribute", "Fix a page, report a mistake or suggest a subject, all through GitHub."],
].map(card).join("")}</nav>
<h2>Diversions</h2><nav class=cards>${[
  ["random.html", icons.dice, "Random entry", "Open an ACOUPedia entry at random."],
  ["random-post.html", icons.dice, "Random post", "Open a post of the blog at random."],
  ["clausewitz-drinking-game.html", icons.glass, "Clausewitz drinking game", `${drinks.length} drinks in ${new Set(drinks.map((d) => d.post)).size} posts so far.`],
  ["all.html?kind=cat", icons.cat, "Cats", "All the cats &amp; felines mentioned on the blog."],
].map(card).join("")}</nav>
<h2 class=sub>Ideas of the blog</h2><ul class="pages two">${(byGroup.get("Ideas and arguments") ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a><p>${esc(c.summary)}</p></li>`).join("")}</ul>
<h2 class=sub>Overviews by theme</h2><div class=parts>${contents}</div>
<h2 class=sub>Most cited</h2><div class=parts>${([["People", ["figure"]], ["Authors, artists and scholars", ["author"]], ["Peoples and places", ["state", "place"]], ["Wars and events", ["event"]], ["Terms", ["term"]], ["Works", ["work"]], ["Fiction", ["fiction"]]] as [string, string[]][]).map(([label, kinds]) => `<section><h2>${label}</h2><ul>${most(kinds).map((e) => `<li>${link(e)}</li>`).join("")}</ul></section>`).join("")}</div></div>`, "index.html"));

console.log(`${pending.length} pages, ${seriesList.length} series`);
for (const p of posts) if (!p.paragraphs.length) problems.push(`posts/${p.id}.json: no paragraph`);
for (const p of problems) console.log("  " + p);
await writeFile(new URL("../extract/addresses.json", import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(W.addresses).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + "\n");
if (problems.some((p) => p !== "clausewitz-drinking-game: no Main posts")) process.exitCode = 1;
