import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, type Concept, type Mention, type Post } from "./corpus";

const root = new URL("../", import.meta.url);
const read = async (path: string) => readFile(new URL(path, root), "utf8");
const concepts: Concept[] = JSON.parse(await read("concepts.json"));
const titles = new Map(concepts.map((c) => [c.slug, c.title]));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const problems: string[] = [];

function inline(text: string, slug: string, mentions: Map<number, Mention>): string {
  return esc(text)
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<b><em>$1</em></b>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[\[([a-z-]+)\]\]/g, (_, s) => {
      if (!titles.has(s)) problems.push(`${slug}: unknown page [[${s}]]`);
      return `<a href="${s}.html">${esc(titles.get(s) ?? s)}</a>`;
    })
    .replace(/(?:\{\{\d+\}\})+/g, (group) =>
      [...group.matchAll(/\{\{(\d+)\}\}/g)]
        .map(([, n]) => {
          const m = mentions.get(+n);
          if (!m) {
            problems.push(`${slug}: unknown citation {{${n}}}`);
            return "";
          }
          return `<a class=cite href="${esc(m.jump)}" title="${esc(`${m.title}: ${m.sentence}`)}">${n}</a>`;
        })
        .filter(Boolean)
        .join("<span class=sep>,</span>"),
    );
}

function render(body: string, slug: string, mentions: Map<number, Mention>): string {
  const out: string[] = [];
  for (const block of body.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n");
    if (lines.every((l) => /^- \{\{\d+\}\}$/.test(l.trim()))) {
      const ms = lines.map((l) => mentions.get(+l.replace(/\D/g, "")));
      if (ms.some((m) => !m)) problems.push(`${slug}: unknown main post`);
      out.push(`<ul class=main>${ms.filter(Boolean).map((m) => `<li><a href="${esc(m!.link)}">${esc(m!.title.replace(/\s+/g, " "))}</a> <span class=meta>${m!.date.slice(0, 4)}</span></li>`).join("")}</ul>`);
    } else if (lines.every((l) => l.startsWith("- "))) {
      out.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2), slug, mentions)}</li>`).join("")}</ul>`);
    } else if (block.startsWith("## ")) out.push(`<h2>${inline(block.slice(3), slug, mentions)}</h2>`);
    else if (block.startsWith("> ")) out.push(`<blockquote>${inline(lines.map((l) => l.replace(/^> ?/, "")).join(" "), slug, mentions)}</blockquote>`);
    else out.push(`<p>${inline(lines.join(" "), slug, mentions)}</p>`);
  }
  return out.join("\n");
}

function allMentions(mentions: Mention[]): string {
  const byPost = Map.groupBy(mentions, (m) => m.post);
  return [...byPost.values()]
    .map((ms) => {
      const [first] = ms;
      const items = ms.map((m) => `<li><a class=cite href="${esc(m.jump)}">${m.n}</a> ${esc(m.sentence)}</li>`).join("");
      return `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span><a href="${esc(first.link)}">${esc(first.title.replace(/\s+/g, " "))}</a></span> <span class=meta>${first.date.slice(0, 4)}${guests[first.post] ? ` · guest post by ${esc(guests[first.post])}` : ""} · ${ms.length}</span><ul hidden>${items}</ul></div>`;
    })
    .join("\n");
}

const nav = [
  ["index.html", "Contents"],
  ["timeline.html", "Timeline"],
  ["series.html", "Series"],
  ["articles.html", "Article list"],
];
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel=stylesheet href=wiki.css>
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
</head><body><nav class=bar><a href=index.html>ACOUP Wiki</a><span class=spacer></span>${nav.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}</nav><main>${main}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
<script>document.querySelector('.theme').addEventListener('click',()=>{const r=document.documentElement,d=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches,t=d?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('acoup-wiki:theme',t)}catch{}});document.addEventListener('click',e=>{const v=e.target.closest('.voir');if(!v||e.target.closest('a'))return;const o=v.getAttribute('aria-expanded')!=='true';v.setAttribute('aria-expanded',o);v.querySelector('.arrow').textContent=o?'▾':'▸';v.parentElement.querySelector('ul').hidden=!o});document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('voir'))e.target.click()})</script>
<script>{const h=decodeURIComponent(location.hash.slice(1)),p=h&&[...document.querySelectorAll('.view:not([hidden]) [data-series]')].find(e=>e.dataset.series===h);if(p){p.querySelector('.voir').click();p.scrollIntoView({block:'center'})}}</script>
<script>document.querySelector('.segtog')?.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.dir&&b.classList.contains('active'))d.dir=d.dir==='0'?'1':'0';if(d.dir){b.querySelector('.dir').textContent=d.dir==='0'?'↓':'↑';b.title=d['t'+d.dir]}for(const x of document.querySelectorAll('.segtog button')){const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on)}const v=d.dir?d.sort+'-'+d.dir:d.sort;for(const w of document.querySelectorAll('.view'))w.hidden=w.dataset.view!==v})</script>
</body></html>
`;

await rm(new URL("site/", root), { recursive: true, force: true });
await mkdir(new URL("site/", root), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("site/wiki.css", root));

const sections = [
  "Ideas and arguments", "Economy and society",
  "Kinds of army", "Troops and weapons", "Sieges and modern war", "Later wars",
  "Rome", "Greece and the Hellenistic world", "Other peoples and places",
  "Ancient and classic authors", "Fiction and games",
];
for (const c of concepts) if (!sections.includes(c.group)) problems.push(`${c.slug}: group "${c.group}" is not in sections`);

const posts: Post[] = (
  await Promise.all((await readdir(new URL("posts/", root))).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await read(`posts/${f}`))))
).sort((a: Post, b: Post) => a.date.localeCompare(b.date));
const years = [...new Set(posts.map((p) => p.date.slice(0, 4)))];

type Built = Concept & { summary: string; body: string; mentionList: Mention[]; postIds: Set<number>; posts: number; since: string; links: Set<string> };
const built: Built[] = [];
for (const c of concepts) {
  let page: string;
  try {
    page = await read(`pages/${c.slug}.md`);
  } catch {
    problems.push(`${c.slug}: no page yet`);
    continue;
  }
  const mentionList: Mention[] = JSON.parse(await read(`mentions/${c.slug}.json`));
  const [, summary = "", body = page] = page.match(/^---\nsummary: (.*)\n---\n([\s\S]*)$/) ?? [];
  const postIds = new Set(mentionList.map((m) => m.post));
  const links = new Set([...body.matchAll(/\[\[([a-z-]+)\]\]/g)].map(([, s]) => s));
  built.push({ ...c, summary, body, mentionList, postIds, posts: postIds.size, since: mentionList.map((m) => m.date).sort()[0] ?? "", links });
}

const postYear = new Map(posts.map((p) => [p.id, p.date.slice(0, 4)]));
const spark = (c: Built) => {
  const counts = years.map((y) => [...c.postIds].filter((id) => postYear.get(id) === y).length);
  const max = Math.max(...counts, 1);
  return `<div class=spark aria-label="Posts mentioning ${esc(c.title)} per year">${years
    .map((y, i) => `<span title="${y}: ${counts[i]} post${counts[i] === 1 ? "" : "s"}"><i style="height:${counts[i] ? Math.max(8, Math.round((counts[i] / max) * 100)) : 0}%"></i><b>${y.slice(2)}</b></span>`)
    .join("")}</div>`;
};
const overlap = (a: Built, b: Built) => [...a.postIds].filter((id) => b.postIds.has(id)).length / Math.sqrt(a.posts * b.posts || 1);
const linkItem = (c: Built) => `<li><a href="${c.slug}.html">${esc(c.title)}</a><span class=meta>${c.posts} posts</span><p>${esc(c.summary)}</p></li>`;

for (const c of built) {
  const mentions = new Map(c.mentionList.map((m) => [m.n, m]));
  const seeAlso = built
    .filter((o) => o !== c && !c.links.has(o.slug))
    .map((o) => [o, overlap(c, o)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([o]) => o);
  const linkedFrom = built.filter((o) => o.links.has(c.slug)).sort((a, b) => a.title.localeCompare(b.title));
  await writeFile(
    new URL(`site/${c.slug}.html`, root),
    shell(
      c.title,
      `<h1>${esc(c.title)}</h1><p class=summary>${esc(c.summary)}</p>${spark(c)}<article>${render(c.body, c.slug, mentions)}</article>
<section class=related><h2>See also</h2><p class=meta>Subjects that come up in the same posts.</p><ul class=pages>${seeAlso.map(linkItem).join("")}</ul>
${linkedFrom.length ? `<h2>Linked from</h2><p class=links>${linkedFrom.map((o) => `<a href="${o.slug}.html">${esc(o.title)}</a>`).join(" · ")}</p>` : ""}</section>
<section class=mentions><h2>Every mention</h2><p class=meta>${c.mentionList.length} sentences in ${c.posts} posts, oldest first. Each number opens the post at that sentence.</p>${allMentions(c.mentionList)}</section>`,
    ),
  );
}
const series = Map.groupBy(
  posts.filter((p) => /,? Part [IVXL\d]+/i.test(p.title)).sort((a, b) => a.date.localeCompare(b.date)),
  (p) => p.title.replace(/^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i, "").split(/,? Part [IVXL\d]+/i)[0].replace(/\s+/g, " ").trim().replace(/[?:,.]+$/, ""),
);
type Sort = [key: string, label: string, orders: [html: string, title?: string][]];
const sorter = (sorts: Sort[], first: string) => {
  const buttons = sorts.map(([k, label, orders]) => {
    const on = k === first;
    const dir = orders.length > 1 ? ` data-dir=0 data-t0="${orders[0][1]}" data-t1="${orders[1][1]}" title="${orders[0][1]}"` : "";
    return `<button type=button data-sort=${k}${dir} aria-pressed=${on}${on ? " class=active" : ""}>${label}${dir ? " <span class=dir>↓</span>" : ""}</button>`;
  });
  const views = sorts.flatMap(([k, , orders]) => orders.map(([html], i) => `<div class=view data-view=${k}${orders.length > 1 ? `-${i}` : ""}${k === first && i === 0 ? "" : " hidden"}>${html}</div>`));
  return `<span class=segtog>${buttons.join("")}</span>\n${views.join("")}`;
};
const seriesList = [...series].filter(([, ps]) => ps.length > 1);
const seriesId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const seriesHtml = (list: typeof seriesList) =>
  list
  .map(([name, ps]) => `<div class=post data-series=${seriesId(name)}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(name)}</span> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span><ul hidden>${ps.map((p) => `<li><a href="${esc(p.link)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></div>`)
  .join("");
const seriesAz = seriesList.toSorted((a, b) => a[0].localeCompare(b[0]));
const seriesByDate = seriesList.toSorted((a, b) => a[1][0].date.localeCompare(b[1][0].date));

const byGroup = Map.groupBy(built, (c) => c.group);
const contents = sections
  .map((g) => `<section><h2>${esc(g)}</h2><ul>${(byGroup.get(g) ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a></li>`).join("")}</ul></section>`)
  .join("");

await writeFile(
  new URL("site/index.html", root),
  shell(
    "ACOUP Wiki",
    `<div class=home><h1>ACOUP Wiki</h1><p class=summary>An encyclopedia of Bret Devereaux’s ideas on <a href="https://acoup.blog">acoup.blog</a>. An unofficial fan tribute, not affiliated with or endorsed by Bret Devereaux.</p>
<div class=parts>${contents}</div></div>`,
    "index.html",
  ),
);
await writeFile(
  new URL("site/series.html", root),
  shell("Series · ACOUP Wiki", `<h1>Series</h1><p class=summary>Multi-part series on acoup.blog.</p>${sorter([["az", "A–Z", [[seriesHtml(seriesAz), "A to Z"], [seriesHtml(seriesAz.toReversed()), "Z to A"]]], ["chrono", "Chronological", [[seriesHtml(seriesByDate.toReversed()), "Most recent first"], [seriesHtml(seriesByDate), "Oldest first"]]]], "chrono")}`, "series.html"),
);
const item = (c: (typeof built)[number]) => `<li><a href="${c.slug}.html">${esc(c.title)}</a><span class=meta>${c.since.slice(0, 4)} · ${c.posts} posts</span><p>${esc(c.summary)}</p></li>`;
const sortKey = (t: string) => t.replace(/^\W+/, "");
const byTitle = built.toSorted((x, y) => sortKey(x.title).localeCompare(sortKey(y.title)));
const byDate = built.toSorted((x, y) => x.since.localeCompare(y.since));
const views: Sort[] = [
  ["az", "A–Z", [[`<ul class=pages>${byTitle.map(item).join("")}</ul>`, "A to Z"], [`<ul class=pages>${byTitle.toReversed().map(item).join("")}</ul>`, "Z to A"]]],
  ["chrono", "Chronological", [[`<ul class=pages>${byDate.toReversed().map(item).join("")}</ul>`, "Most recent first"], [`<ul class=pages>${byDate.map(item).join("")}</ul>`, "Oldest first"]]],
  ["section", "By section", [[sections.map((g) => `<section><h2>${esc(g)}</h2><ul class=pages>${(byGroup.get(g) ?? []).map(item).join("")}</ul></section>`).join("")]]],
];
await writeFile(
  new URL("site/articles.html", root),
  shell(
    "Article list · ACOUP Wiki",
    `<h1>Article list</h1><p class=summary>Every article, with a one-line summary, the year the blog first discussed it and how many posts mention it.</p>
${sorter(views, "az")}`,
    "articles.html",
  ),
);

const postConcepts = new Map<number, Built[]>();
for (const c of built) for (const id of c.postIds) postConcepts.set(id, [...(postConcepts.get(id) ?? []), c]);
const words = posts.reduce((n, p) => n + p.paragraphs.join(" ").split(/\s+/).filter(Boolean).length, 0);
const perYear = years.map((y) => posts.filter((p) => p.date.startsWith(y)));
const maxYear = Math.max(...perYear.map((ps) => ps.length));
const t0 = Date.parse(`${years[0]}-01-01`);
const t1 = Date.parse(`${+years.at(-1)! + 1}-01-01`);
const at = (d: string) => ((Date.parse(d) - t0) / (t1 - t0)) * 100;
const yearCols = years.map((y) => `<span style="left:${at(`${y}-01-01`)}%">${y}</span>`).join("");
const frise = seriesByDate
  .map(([name, ps]) => {
    const left = at(ps[0].date);
    const width = Math.max(at(ps.at(-1)!.date) - left, 0.6);
    const label = `${esc(name)}, ${ps.length} parts, ${ps[0].date.slice(0, 7)} to ${ps.at(-1)!.date.slice(0, 7)}`;
    return `<a class=row href="series.html#${seriesId(name)}" title="${label}"><i style="left:${left}%;width:${width}%"></i><span style="${left > 62 ? `right:${100 - left}%;text-align:right` : `left:${left + width}%`}">${esc(name)}</span></a>`;
  })
  .join("");
const top = built.toSorted((a, b) => b.posts - a.posts).slice(0, 5);
const archive = perYear
  .map((ps, i) => `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${years[i]}</span> <span class=meta>${ps.length} posts</span><ul hidden>${ps
    .map((p) => `<li><span class=meta>${p.date.slice(5)}</span> <a href="${esc(p.link)}">${esc(p.title.replace(/\s+/g, " "))}</a>${guests[p.id] ? ` <span class=meta>guest post by ${esc(guests[p.id])}</span>` : ""}${(postConcepts.get(p.id) ?? []).length ? `<span class=topics>${postConcepts.get(p.id)!.map((c) => `<a href="${c.slug}.html">${esc(c.title)}</a>`).join(" · ")}</span>` : ""}</li>`)
    .join("")}</ul></div>`)
  .join("");
await writeFile(
  new URL("site/timeline.html", root),
  shell(
    "Timeline · ACOUP Wiki",
    `<div class=wide><h1>Timeline</h1><p class=summary>${posts.length} posts from ${years[0]} to ${years.at(-1)}, about ${Math.round(words / 100000) / 10} million words, ${Object.keys(guests).length} guest posts, ${seriesList.length} series. Most discussed: ${top.map((c) => `<a href="${c.slug}.html">${esc(c.title)}</a> (${c.posts})`).join(", ")}.</p>
<h2>Posts per year</h2><div class=peryear>${perYear.map((ps, i) => `<span title="${years[i]}: ${ps.length} posts" style="left:${at(`${years[i]}-01-01`)}%;width:${100 / years.length}%"><i style="height:${Math.round((ps.length / maxYear) * 100)}%"></i><b>${ps.length}</b></span>`).join("")}</div>
<h2>Series</h2><div class=frise><div class=years>${yearCols}</div>${frise}</div>
<h2>Archive</h2>${archive}</div>`,
    "timeline.html",
  ),
);

console.log(`${built.length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
