import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, type Concept, type Mention, type Post } from "./corpus";

const root = new URL("../", import.meta.url);
const read = async (path: string) => readFile(new URL(path, root), "utf8");
const concepts: Concept[] = JSON.parse(await read("concepts.json"));
const titles = new Map(concepts.map((c) => [c.slug, c.title]));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const problems: string[] = [];
let noteNo = new Map<number, number>();
let citeSeen = new Map<number, number>();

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
          const k = noteNo.get(+n);
          const j = k ? (citeSeen.get(k) ?? 0) : 0;
          if (k) citeSeen.set(k, j + 1);
          return `<a class=cite${k ? ` id=c${k}${j ? "-" + j : ""}` : ""} href="${esc(m.jump)}" data-s="${esc(m.sentence)}" data-p="${esc(`${m.title.replace(/\s+/g, " ")} · ${m.date.slice(0, 4)}`)}">${noteNo.get(+n) ?? n}</a>`;
        })
        .filter(Boolean)
        .join("<span class=sep>,</span>"),
    );
}

function render(body: string, slug: string, mentions: Map<number, Mention>): string {
  const out: string[] = [];
  for (const block of body.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n");
    if (lines.every((l) => l.startsWith("- "))) {
      out.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2), slug, mentions)}</li>`).join("")}</ul>`);
    } else if (block.startsWith("## ")) out.push(`<h2>${inline(block.slice(3), slug, mentions)}</h2>`);
    else if (block.startsWith("> ")) out.push(`<blockquote>${inline(lines.map((l) => l.replace(/^> ?/, "")).join(" "), slug, mentions)}</blockquote>`);
    else out.push(`<p>${inline(lines.join(" "), slug, mentions)}</p>`);
  }
  return out.join("\n");
}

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

function allMentions(mentions: Mention[], re: RegExp): string {
  const byPost = Map.groupBy(mentions, (m) => m.post);
  return [...byPost.values()]
    .map((ms) => {
      const [first] = ms;
      const items = ms.map((m) => `<li><span class=meta>${m.n}</span><span>${bold(m.sentence, re)} <a class=go href="${esc(m.jump)}" aria-label="Read in context">↗</a></span></li>`).join("");
      return `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span><a href="${esc(first.link)}">${esc(first.title.replace(/\s+/g, " "))}</a></span> <span class=meta>${first.date.slice(0, 4)}${guests[first.post] ? ` · guest post by ${esc(guests[first.post])}` : ""} · ${ms.length}</span><ul hidden>${items}</ul></div>`;
    })
    .join("\n");
}

const nav = [
  ["index.html", "Contents"],
  ["timeline.html", "Timeline"],
  ["series.html", "Series"],
  ["articles.html", "<span class=w>Article list</span><span class=m>Articles</span>"],
];
const external = (html: string) => html.replace(/<a ([^>]*?)href="(https?:)/g, '<a $1target=_blank rel=noopener href="$2');
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel=stylesheet href=wiki.css>
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
</head><body><nav class=bar><span class=spacer></span>${nav.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}</nav><main>${external(main)}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
<script>document.querySelector('.theme').addEventListener('click',()=>{const r=document.documentElement,d=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches,t=d?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('acoup-wiki:theme',t)}catch{}});document.addEventListener('click',e=>{const v=e.target.closest('.voir');if(!v||e.target.closest('a'))return;const o=v.getAttribute('aria-expanded')!=='true';v.setAttribute('aria-expanded',o);v.querySelector('.arrow').textContent=o?'▾':'▸';v.parentElement.querySelector('ul').hidden=!o});document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('voir'))e.target.click()})</script>
<script>{const h=decodeURIComponent(location.hash.slice(1)),p=h&&[...document.querySelectorAll('.view:not([hidden]) [data-series]')].find(e=>e.dataset.series===h);if(p){p.querySelector('.voir').click();p.scrollIntoView({block:'center'})}}</script>
<script>{let m,c,t,h,last;const card=document.createElement('div');card.className='preview';card.hidden=true;document.body.append(card);const hide=()=>{clearTimeout(t);h=setTimeout(()=>{card.hidden=true;c=null},200)};card.addEventListener('mouseenter',()=>clearTimeout(h));card.addEventListener('mouseleave',hide);const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;return e};let pj;const data=async a=>{if(a.dataset.s)return null;if(a.dataset.id){pj??=fetch('posts.json').then(r=>r.json());return(await pj)[a.dataset.id]}m??=fetch('previews.json').then(r=>r.json());return(await m)[a.getAttribute('href').slice(0,-5)]};const show=(a,d)=>{c=a;clearTimeout(h);card.replaceChildren();card.classList.toggle('quote',!d);if(d)card.append(el('b','',d[0]),...(d[3]?[el('span','meta date',d[3])]:[]),el('p','',d[1]),...(d[2]?[el('span','meta',d[2])]:[]));else{const l=el('a','more','Read in context ›');l.href=a.href;l.target='_blank';l.rel='noopener';const q=el('p','','');const ar=a.closest('article');const re=new RegExp(ar.dataset.re,ar.dataset.fl);let i=0;for(const x of a.dataset.s.matchAll(re)){if(!x[0])continue;q.append(a.dataset.s.slice(i,x.index),el('b','',x[0]));i=x.index+x[0].length}q.append(a.dataset.s.slice(i));card.append(q,el('span','meta',a.dataset.p),l)}const r=a.getBoundingClientRect();card.style.left=Math.max(8,Math.min(r.left+scrollX,scrollX+innerWidth-360))+'px';card.style.top=r.bottom+scrollY+6+'px';card.hidden=false};const target=e=>{const a=e.target.closest?.('main a[href$=".html"],article a.cite,a.d[data-id]');return a&&!a.closest('.pages')?a:null};matchMedia('(hover:hover)').matches&&document.addEventListener('mouseover',async e=>{const a=target(e);if(!a||a===c)return;const d=await data(a);if(!d&&!a.dataset.s)return;clearTimeout(h);clearTimeout(t);t=setTimeout(()=>show(a,d),350);a.addEventListener('mouseleave',hide,{once:true})});document.addEventListener('click',e=>{const a=e.target.closest?.('article a.cite');if(a){e.preventDefault();clearTimeout(t);card.hidden=true;c=null;last=a;location.hash='n'+a.textContent}else if(e.target.closest?.('.notes .back')&&last?.textContent===e.target.textContent){e.preventDefault();location.hash=last.id}else if(!e.target.closest?.('.preview'))card.hidden=true,c=null})}</script>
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

const overlap = (a: Built, b: Built) => [...a.postIds].filter((id) => b.postIds.has(id)).length / Math.sqrt(a.posts * b.posts || 1);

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
for (const p of posts) {
  if (/,? Part [IVXL\d]+/i.test(p.title)) continue;
  const t = p.title.replace(/^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i, "").replace(/\s+/g, " ");
  const name = [...series.keys()].find((n) => series.get(n)!.length > 1 && new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[,:.] `).test(t));
  if (name) series.get(name)!.push(p), series.get(name)!.sort((x, y) => x.date.localeCompare(y.date));
}
const seriesList = [...series].filter(([, ps]) => ps.length > 1);
const seriesId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const seriesOf = new Map(seriesList.flatMap(([name, ps]) => ps.map((p) => [p.id, name] as const)));
const postById = new Map(posts.map((p) => [p.id, p]));
const plain = (t: string) => t.replace(/\s+/g, " ").replace(/^(Collections?|Fireside|New Acquisitions|Miscellanea|Referenda ad Senatum):\s*/i, "");
const part = (t: string, name: string) => t.match(/Part ([IVXL]+[a-z]?|\d+)/i)?.[1] ?? plain(t).slice(name.length).replace(/^[,:.]\s*/, "").split(":")[0];
const mainLine = (ids: number[]) => {
  const named = [...new Set(ids.map((id) => seriesOf.get(id)).filter(Boolean))] as string[];
  const lone = ids.filter((id) => !seriesOf.has(id)).map((id) => postById.get(id)!);
  const bits = [
    ...named.map((name) => {
      const ps = series.get(name)!;
      return `the series <a href="series.html#${seriesId(name)}"><em>${esc(name)}</em></a> (${ps.map((p) => `<a href="${esc(p.link)}">${esc(part(p.title, name))}</a>`).join(", ")})`;
    }),
    ...lone.map((p) => `<a href="${esc(p.link)}"><em>${esc(plain(p.title))}</em></a> (${p.date.slice(0, 4)})`),
  ];
  if (!bits.length) return "";
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits.at(-1)}` : bits[0];
  return `<p class=lead>Treated at length in ${list}.</p>`;
};

await writeFile(new URL("site/previews.json", root), JSON.stringify(Object.fromEntries(built.map((c) => [c.slug, [c.title, c.summary, `${c.posts} posts · since ${c.since.slice(0, 4)}`]]))));
for (const c of built) {
  const mentions = new Map(c.mentionList.map((m) => [m.n, m]));
  const [text, mainBlock = ""] = c.body.split(/\n## Main posts\s*\n/);
  const mainIds = [...new Set([...mainBlock.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => mentions.get(+n)?.post).filter((x): x is number => x != null))];
  if (!mainBlock) problems.push(`${c.slug}: no Main posts`);
  const seeAlso = built
    .filter((o) => o !== c && !c.links.has(o.slug))
    .map((o) => [o, overlap(c, o)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([o]) => o);
  const re = pattern(c);
  const used = [...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map(([, n]) => +n))].map((n) => mentions.get(n)).filter((m): m is Mention => !!m);
  noteNo = new Map(used.map((m, i) => [m.n, i + 1]));
  citeSeen = new Map();
  const notes = used.length ? `<h2>Notes</h2><ol class=notes>${used.map((m, i) => `<li id=n${i + 1}><a class=back href=#c${i + 1}>${i + 1}</a><span>${bold(m.sentence, re)} <a class=src href="${esc(m.jump)}">${esc(m.title.replace(/\s+/g, " "))}, ${m.date.slice(0, 4)}</a></span></li>`).join("")}</ol>` : "";
  const linkedFrom = built.filter((o) => o.links.has(c.slug)).sort((a, b) => a.title.localeCompare(b.title));
  await writeFile(
    new URL(`site/${c.slug}.html`, root),
    shell(
      c.title,
      `<h1>${esc(c.title)}</h1><p class=summary>${esc(c.summary)}</p>${mainLine(mainIds)}<article data-re="${esc(pattern(c).source)}" data-fl=${pattern(c).flags}>${render(text, c.slug, mentions)}</article>
<section class=related><h2>See also</h2><p class=links>${seeAlso.map((o) => `<a href="${o.slug}.html">${esc(o.title)}</a>`).join(" · ")}</p>
${linkedFrom.length ? `<h2>Linked from</h2><p class=links>${linkedFrom.map((o) => `<a href="${o.slug}.html">${esc(o.title)}</a>`).join(" · ")}</p>` : ""}${notes}</section>
<section class=mentions><h2>Every mention</h2>${allMentions(c.mentionList, pattern(c))}</section>`,
    ),
  );
}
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
  shell("Series · ACOUP Wiki", `<h1>Series</h1>${sorter([["az", "A–Z", [[seriesHtml(seriesAz), "A to Z"], [seriesHtml(seriesAz.toReversed()), "Z to A"]]], ["chrono", "Chronological", [[seriesHtml(seriesByDate.toReversed()), "Most recent first"], [seriesHtml(seriesByDate), "Oldest first"]]]], "chrono")}`, "series.html"),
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
    `<h1>Article list</h1>
${sorter(views, "az")}`,
    "articles.html",
  ),
);

const excerpt = (p: Post) => {
  const t = (p.paragraphs.find((x) => x.length > 160) ?? p.paragraphs[0] ?? "").replace(/\s+/g, " ").trim();
  return t.length > 340 ? t.slice(0, t.lastIndexOf(" ", 330)) + "…" : t;
};
await writeFile(new URL("site/posts.json", root), JSON.stringify(Object.fromEntries(posts.map((p) => [p.id, [p.title.replace(/\s+/g, " "), excerpt(p), "", [new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), guests[p.id] && `guest post by ${guests[p.id]}`].filter(Boolean).join(" · ")]]))));
const inSeries = new Map(seriesList.flatMap(([name, ps]) => ps.map((p) => [p.id, name] as const)));
const short = /^(Gap Week|Fireside|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission)/i;
const pos = (d: string) => {
  const y = +d.slice(0, 4);
  return ((Date.parse(d) - Date.UTC(y, 0, 1)) / (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1))) * 100;
};
const dot = (p: Post, cls: string) => `<a class="${cls}" href="${esc(p.link)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}" style="left:${pos(p.date).toFixed(2)}%"></a>`;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grid = months.map((_, i) => `<i style="left:${((i / 12) * 100).toFixed(2)}%"></i>`).join("");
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
        return `<div class=ser style="--lane:${lane + 2}"><i class=span style="left:${start.toFixed(2)}%;width:${(end - start).toFixed(2)}%"></i>${sp.map((p) => dot(p, "d s")).join("")}<a class=lab href="series.html#${seriesId(name)}" style="${right ? `left:${end.toFixed(2)}%` : `right:${(100 - start).toFixed(2)}%`}">${esc(name)}</a></div>`;
      })
      .join("");
    return `<section class=yr><h2>${y}</h2><div class=track style="--lanes:${lanes.length + 2}">${grid}<div class=ser style="--lane:0">${essays.map((p) => dot(p, "d")).join("")}</div><div class=ser style="--lane:1">${shorts.map((p) => dot(p, "d o")).join("")}</div>${rows}</div></section>`;
  })
  .join("");
await writeFile(
  new URL("site/timeline.html", root),
  shell(
    "Timeline · ACOUP Wiki",
    `<div class=wide><h1>Timeline</h1>
<p class="meta legend"><span><span class="d"></span> essay</span><span><span class="d o"></span> gap week, Fireside and other short posts</span><span><span class="d s"></span> series part</span></p>
<div class=frise><div class=months>${months.map((m, i) => `<span style="left:${((i / 12) * 100).toFixed(2)}%">${m}</span>`).join("")}</div>
${yearBlocks}</div></div>`,
    "timeline.html",
  ),
);

console.log(`${built.length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
