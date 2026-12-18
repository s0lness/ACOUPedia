import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, jumpLink, type Concept, type Mention, type Post } from "./corpus";
import { loadReference, postCount, type Hit } from "./reference";

const root = new URL("../", import.meta.url);
const read = async (path: string) => readFile(new URL(path, root), "utf8");
const concepts: Concept[] = JSON.parse(await read("concepts.json"));
const titles = new Map(concepts.map((c) => [c.slug, c.title]));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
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

function allMentions(mentions: Mention[], re: RegExp): string {
  const byPost = Map.groupBy(mentions, (m) => m.post);
  return [...byPost.values()]
    .map((ms) => {
      const [first] = ms;
      const items = ms.map((m) => `<li><span class=meta>${m.n}</span><span>${bold(m.sentence, re)} <a class=go href="${esc(m.jump)}" aria-label="Read in context"></a></span></li>`).join("");
      return `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(first.title.replace(/\s+/g, " "))}</span> <span class=meta>${first.date.slice(0, 4)}${guests[first.post] ? ` · guest post by ${esc(guests[first.post])}` : ""} · ${ms.length}</span> <a class=go href="${esc(first.link)}" data-id=${first.post} aria-label="Open the post"></a><ul hidden>${items}</ul></div>`;
    })
    .join("\n");
}

type Drink = { post: number; title: string; date: string; link: string; sentence: string; jump: string };
const drinks: Drink[] = JSON.parse(await read("drinks.json"));
const drinkSection = () => {
  const [first] = drinks, last = drinks.at(-1)!;
  const month = (d: string) => new Date(d).toLocaleString("en", { month: "long", year: "numeric" });
  const items = drinks.map((d) => `<li><span class=meta>${d.date.slice(0, 4)}</span><span>${bold(d.sentence, /\([^()]*drink[^()]*\)/gi)} <a class=go href="${esc(d.jump)}" aria-label="Read in context"></a></span></li>`).join("");
  return `<section class="mentions drinks"><h2 id="drinking-game">Drinking game</h2><p>The blog flags its references to Clausewitz with “(drink!)”, a drinking game for readers. Played through the whole blog, it comes to <b>${drinks.length} drinks</b> in ${new Set(drinks.map((d) => d.post)).size} posts, from <a href="${esc(first.link)}" data-id=${first.post}>${esc(first.title.replace(/^Collections: /, ""))}</a> (${month(first.date)}) to ${month(last.date)}. Not every one is marked: of a glossary of military terms, the blog says “just be drinking for the whole glossary, more or less.”</p><div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>All ${drinks.length} drinks</span><ul hidden>${items}</ul></div></section>`;
};

const nav = [
  ["index.html", "Contents"],
  ["timeline.html", "Timeline"],
  ["articles.html", "Article list"],
  ["bibliography.html", "Bibliography"],
  ["names.html", "Index"],
  ["glossary.html", "Glossary"],
];
const refPages = ["bibliography.html", "names.html", "glossary.html"];
const external = (html: string) => html.replace(/<a ([^>]*?)href="(https?:)/g, '<a $1target=_blank rel=noopener href="$2');
const findClient = String.raw`{const fb=document.querySelector('.findb'),box=document.querySelector('.find'),q=box.querySelector('input'),out=box.querySelector('.findr');let idx;const norm=t=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();const load=()=>idx??=Promise.all([fetch('previews.json').then(r=>r.json()),fetch('posts.json').then(r=>r.json()),fetch('refsearch.json').then(r=>r.json())]).then(([pv,po,rs])=>({subj:Object.entries(pv).map(([slug,d])=>({slug,d,t:norm(d[0]),s:norm(d[1])})),posts:Object.entries(po).reverse().map(([id,d])=>({id,d,t:norm(d[0])})),rs}));const li=(href,title,meta,id)=>{const l=document.createElement('li'),a=document.createElement('a');a.href=href;a.textContent=title;if(id){a.dataset.id=id;a.target='_blank';a.rel='noopener'}l.append(a);if(meta){const m=document.createElement('span');m.className='meta';m.textContent=' '+meta;l.append(' ',m)}return l};const head=t=>{const h=document.createElement('h2');h.textContent=t;return h};const set=o=>{fb.setAttribute('aria-expanded',o);box.hidden=!o;if(o){load();q.focus()}};fb.addEventListener('click',()=>set(box.hidden));q.addEventListener('keydown',e=>{if(e.key==='Escape'){set(false);fb.focus()}});q.addEventListener('input',async()=>{const v=q.value,w=norm(v).split(' ').filter(Boolean);if(!w.length){out.replaceChildren();return}const {subj,posts,rs}=await load();if(q.value!==v)return;const has=t=>w.every(x=>t.includes(x));const S=subj.filter(x=>has(x.t)).concat(subj.filter(x=>!has(x.t)&&has(x.s))),P=posts.filter(x=>has(x.t));out.replaceChildren();const R=[['bibliography.html','Bibliography'],['names.html','Index'],['glossary.html','Glossary']].map(([f,l],i)=>[f,l,rs[i].filter(has).length]).filter(x=>x[2]);if(R.length){const p=document.createElement('p');p.className='meta';p.append('In ');R.forEach(([f,l,n],i)=>{const a=document.createElement('a');a.href=f+'?q='+encodeURIComponent(v);a.textContent=l+' ('+n+')';if(i)p.append(', ');p.append(a)});out.append(p)}if(S.length){const u=document.createElement('ul');u.className='plist';u.append(...S.slice(0,12).map(x=>li(x.slug+'.html',x.d[0],x.d[2])));out.append(head('Subjects'),u)}if(P.length){const u=document.createElement('ul');u.className='plist';u.append(...P.slice(0,20).map(x=>li(x.d[4],x.d[0],x.d[3],x.id)));out.append(head('Posts'+(P.length>20?' (first 20 of '+P.length+')':'')),u)}if(!S.length&&!P.length&&!R.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.append(p)}window.paintRead?.(out)})}`;
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=icon href=favicon.svg type="image/svg+xml">
<title>${esc(title)}</title><link rel=stylesheet href="wiki.css?v=${cssVersion}">
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
</head><body><nav class=bar><a class=brand href=index.html>ACOUPedia</a><span class=spacer></span><button type=button class=findb aria-label="Search the wiki" aria-expanded=false>🔍</button><button type=button class=menub aria-expanded=false><span class=arrow>▸</span> Menu</button><span class=navl>${nav.map(([href, label]) => `<a href=${href}${href === here ? " aria-current=page" : ""}>${label}</a>`).join("")}</span></nav><div class=find hidden><input type=search placeholder="Search subjects, posts, names and terms" aria-label="Search the wiki" autocomplete=off><div class=findr></div></div><main>${external(main)}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
<script>${findClient}</script>
<script>{const b=document.querySelector('.menub');b.addEventListener('click',()=>{const o=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',o);b.querySelector('.arrow').textContent=o?'▾':'▸';b.parentElement.classList.toggle('open',o)})}</script>
<script>document.querySelector('.theme').addEventListener('click',()=>{const r=document.documentElement,d=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches,t=d?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('acoup-wiki:theme',t)}catch{}});document.addEventListener('click',e=>{const v=e.target.closest('.voir');if(!v||e.target.closest('a'))return;const o=v.getAttribute('aria-expanded')!=='true';v.setAttribute('aria-expanded',o);v.querySelector('.arrow').textContent=o?'▾':'▸';v.parentElement.querySelector('ul').hidden=!o});document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('voir'))e.target.click()})</script>

<script>{const toc=document.querySelector('.toc');if(toc){const ls=[...toc.querySelectorAll('a')],hs=ls.map(a=>document.getElementById(a.hash.slice(1)));let f=0;const mark=()=>{f=0;let i=-1;hs.forEach((h,j)=>{if(h&&h.getBoundingClientRect().top<innerHeight*0.3)i=j});ls.forEach((a,j)=>a.toggleAttribute('aria-current',j===i))};addEventListener('scroll',()=>{if(!f)f=requestAnimationFrame(mark)},{passive:true});mark()}}</script>
<script>{const K='acoup-wiki:read';let read;try{read=new Set(JSON.parse(localStorage.getItem(K)||'[]'))}catch{read=new Set}let seen;try{seen=new Set(JSON.parse(localStorage.getItem(K+'-pages')||'[]'))}catch{seen=new Set}if(document.querySelector('article[data-re]')){seen.add(location.pathname.split('/').pop().replace(/[.]html$/,''));try{localStorage.setItem(K+'-pages',JSON.stringify([...seen]))}catch{}}const paint=r=>{for(const a of r.querySelectorAll('a[data-id]'))if(read.has(a.dataset.id)){a.classList.add('read');a.closest('.plist li')?.classList.add('read')}for(const a of r.querySelectorAll('.parts a,.links a,.findr a,.start-list p a,.lead a'))if(seen.has(a.getAttribute('href').replace(/[.]html$/,''))){a.classList.add('seen');a.closest('.findr li')?.classList.add('read')}};paint(document);document.addEventListener('click',e=>{const a=e.target.closest?.('a[data-id]');if(!a||e.defaultPrevented)return;read.add(a.dataset.id);try{localStorage.setItem(K,JSON.stringify([...read]))}catch{}for(const x of document.querySelectorAll('a[data-id="'+a.dataset.id+'"]')){x.classList.add('read');x.closest('.plist li')?.classList.add('read')}});window.paintRead=paint}</script>

<script>{let m,pj,c,t,h,last;const touch=!matchMedia('(hover:hover)').matches;const card=document.createElement('div');card.className='preview';card.hidden=true;document.body.append(card);const close=()=>{clearTimeout(t);card.hidden=true;c=null};const hide=()=>{clearTimeout(t);h=setTimeout(close,200)};card.addEventListener('mouseenter',()=>clearTimeout(h));card.addEventListener('mouseleave',hide);const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;return e};const link=(a,text)=>{const l=el('a','more',text);l.href=a.href;if(a.dataset.id)l.dataset.id=a.dataset.id;if(a.target)l.target='_blank',l.rel='noopener';return l};const data=async a=>{if(a.dataset.s)return null;if(a.dataset.id){pj??=fetch('posts.json').then(r=>r.json());return(await pj)[a.dataset.id]}m??=fetch('previews.json').then(r=>r.json());return(await m)[a.getAttribute('href').slice(0,-5)]};const show=(a,d)=>{if(c!==a)return;clearTimeout(h);card.replaceChildren();card.classList.toggle('quote',!d);if(d){card.append(el('b','',d[0]),...(d[3]?[el('span','meta date',d[3])]:[]),el('p','',d[1]),...(d[2]?[el('span','meta',d[2])]:[]));if(touch)card.append(link(a,'Open ›'))}else{const q=el('p','','');const ar=a.closest('article');const re=new RegExp(ar.dataset.re,ar.dataset.fl);let i=0;for(const x of a.dataset.s.matchAll(re)){if(!x[0])continue;q.append(a.dataset.s.slice(i,x.index),el('b','',x[0]));i=x.index+x[0].length}q.append(a.dataset.s.slice(i));card.append(q,el('span','meta',a.dataset.p),link(a,'Read in context ›'))}card.hidden=false;const r=a.getBoundingClientRect();card.style.left=Math.max(8,Math.min(r.left,innerWidth-card.offsetWidth-8))+scrollX+'px';card.style.top=r.bottom+scrollY+6+'px'};const target=e=>e.target.closest?.('main a[href$=".html"],article a.cite,main a[data-id]');if(!touch)document.addEventListener('mouseover',async e=>{const a=target(e);if(!a||a===c)return;clearTimeout(h);clearTimeout(t);const d=await data(a);if(!d&&!a.dataset.s)return;t=setTimeout(()=>{c=a;show(a,d)},350);a.addEventListener('mouseleave',hide,{once:true})});document.addEventListener('click',async e=>{const a=target(e);if(touch&&a&&a!==c&&!a.closest('.parts')){e.preventDefault();c=a;const d=await data(a);if(d||a.dataset.s)show(a,d);return}if(a?.matches('article a.cite')){e.preventDefault();close();last=a;location.hash='n'+a.textContent}else if(e.target.closest?.('.notes .back')&&last?.textContent===e.target.textContent){e.preventDefault();location.hash=last.id}else if(!e.target.closest?.('.preview'))close()})}</script>
</body></html>
`;

await rm(new URL("site/", root), { recursive: true, force: true });
await mkdir(new URL("site/", root), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("site/wiki.css", root));
await copyFile(new URL("src/favicon.svg", root), new URL("site/favicon.svg", root));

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
      return `the series <a href="articles.html#${seriesId(name)}"><em>${esc(name)}</em></a> (${ps.map((p) => `<a href="${esc(p.link)}">${esc(part(p.title, name))}</a>`).join(", ")})`;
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
  const notes = used.length ? `<h2 id=notes>Notes</h2><ol class=notes>${used.map((m, i) => `<li id=n${i + 1}><a class=back href=#c${i + 1}>${i + 1}</a><span>${bold(m.sentence, re)} <a class=src href="${esc(m.jump)}">${esc(m.title.replace(/\s+/g, " "))}, ${m.date.slice(0, 4)}</a></span></li>`).join("")}</ol>` : "";
  const body = render(text, c.slug, mentions);
  const linkedFrom = built.filter((o) => o.links.has(c.slug)).sort((a, b) => a.title.localeCompare(b.title));
  await writeFile(
    new URL(`site/${c.slug}.html`, root),
    shell(
      c.title,
      `<h1>${esc(c.title)}</h1><p class=summary>${linkBret(esc(c.summary))}</p>${mainLine(mainIds)}${toc(body + (c.slug === "clausewitz" ? drinkSection() : ""))}<article data-re="${esc(pattern(c).source)}" data-fl=${pattern(c).flags}>${body}</article>${c.slug === "clausewitz" ? drinkSection() : ""}
<section class=related><h2 id=see-also>See also</h2><p class=links>${seeAlso.map((o) => `<a href="${o.slug}.html">${esc(o.title)}</a>`).join(" · ")}</p>
${linkedFrom.length ? `<h2>Linked from</h2><p class=links>${linkedFrom.map((o) => `<a href="${o.slug}.html">${esc(o.title)}</a>`).join(" · ")}</p>` : ""}${notes}</section>
<section class=mentions><h2 id=every-mention>Every mention</h2>${allMentions(c.mentionList, pattern(c))}</section>`,
    ),
  );
}
const seriesSummary: Record<string, string> = JSON.parse(await read("series.json"));
for (const [name] of seriesList) if (!seriesSummary[name]) problems.push(`series.json: no summary for "${name}"`);
const seriesHtml = (list: typeof seriesList) =>
  list
  .map(([name, ps]) => `<li class=serli data-series=${seriesId(name)}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(name)}</span> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span>${seriesSummary[name] ? `<p class=sum>${esc(seriesSummary[name])}</p>` : ""}<ul hidden>${ps.map((p) => `<li><a href="${esc(p.link)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></li>`)
  .join("");
const seriesByDate = seriesList.toSorted((a, b) => a[1][0].date.localeCompare(b[1][0].date));

const byGroup = Map.groupBy(built, (c) => c.group);
const contents = sections
  .map((g) => `<section><h2>${esc(g)}</h2><ul>${(byGroup.get(g) ?? []).map((c) => `<li><a href="${c.slug}.html">${esc(c.title)}</a></li>`).join("")}</ul></section>`)
  .join("");

await writeFile(
  new URL("site/index.html", root),
  shell(
    "ACOUPedia",
    `<div class=home><h1>ACOUPedia</h1><p class=summary>An encyclopedia of the ideas of ${blog}, the blog of ${bret}. An unofficial fan tribute, not affiliated with or endorsed by ${bret}. Built with the help of artificial intelligence and reviewed by <a href="https://sylve.org">Sylve Chevet</a>.</p>
<nav class=cards>${[
  ["start.html", "Start here", "New to the blog? Eight series that carry most of its big ideas, in reading order."],
  ["timeline.html", "Timeline", "Every post since 2019 on one chart, with each series laid out as it ran."],
  ["articles.html", "Article list", `All ${posts.length} posts, and the ${seriesList.length} multi-part series summed up in a line each.`],
  ["bibliography.html", "Bibliography", "Every book, article, ancient source, film and game cited, filtered by type and period."],
  ["names.html", "Index", "The people, peoples, places, wars and fictional worlds discussed, by category and world."],
  ["glossary.html", "Glossary", "The technical and foreign terms used, and the expressions coined on the blog."],
].map(([href, t, d]) => `<a href=${href}><b>${t}</b><span>${d}</span></a>`).join("")}</nav>
<div class=parts>${contents}</div></div>`,
    "index.html",
  ),
);
const startHere: [series: string, wiki: string, why: string][] = [
  ["The Siege of Gondor", "siege-of-gondor", "The siege of Minas Tirith, in Jackson’s film and Tolkien’s book, read by a military historian: the blog’s first and most popular series."],
  ["This. Isn’t. Sparta", "sparta", "Sparta behind the legend: the helots, the agoge, and a military record far weaker than its reputation."],
  ["The Fremen Mirage", "fremen-mirage", "The idea that hardy, poor peoples beat rich, settled ones, checked against the historical record."],
  ["Bread, How Did They Make It", "subsistence-farming", "How pre-modern farmers lived: households, risk, and the grain that fed everything else."],
  ["Logistics, How Did They Do It", "logistics", "How armies were fed and moved, and why supply decides what a campaign can do."],
  ["Clothing, How Did They Make It", "textiles", "The enormous, mostly female labour behind every piece of cloth."],
  ["The Universal Warrior", "universal-warrior", "Why there is no single warrior ethos shared across all times and cultures."],
  ["How to Roman Republic 101", "roman-constitution", "How the Roman Republic was actually governed: assemblies, magistrates and the Senate."],
];
for (const [name, slug] of startHere) {
  if (!series.has(name)) problems.push(`start.html: unknown series "${name}"`);
  if (!titles.has(slug)) problems.push(`start.html: unknown page "${slug}"`);
}
await writeFile(
  new URL("site/start.html", root),
  shell(
    "Start here · ACOUPedia",
    `<h1>Start here</h1><p class=summary>A reading order for newcomers to ${bret}’s ${blog}: eight series that carry most of its big ideas.</p>
<ol class=start-list>${startHere.filter(([name]) => series.has(name)).map(([name, slug, why]) => { const ps = series.get(name)!; return `<li><a class=name href="articles.html#${seriesId(name)}">${esc(name)}</a> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span> <a class=go href="${esc(ps[0].link)}" data-id=${ps[0].id} aria-label="Open part I"></a><p>${esc(why)} <a href="${slug}.html">${esc(titles.get(slug)!)}</a></p></li>`; }).join("")}</ol>`,
    "start.html",
  ),
);
await writeFile(new URL("site/_redirects", root), "/series /articles?type=series 301\n/series.html /articles?type=series 301\n");
const subjectsOf = new Map<number, [Built, number][]>();
for (const c of built) for (const [id, ms] of Map.groupBy(c.mentionList, (m) => m.post)) (subjectsOf.get(id) ?? subjectsOf.set(id, []).get(id)!).push([c, ms.length]);
for (const l of subjectsOf.values()) l.sort((a, b) => b[1] - a[1]);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const typeOf = (p: Post) => guests[p.id] ? "guest" : seriesOf.has(p.id) ? "series" : /^Fireside/i.test(p.title) ? "fireside" : /^(Gap Week|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission|Things You Might)|Hiatus/i.test(p.title.trim()) ? "short" : "essay";
const typeCount = Map.groupBy(posts, typeOf);
const postItem = (p: Post) => {
  const subj = (subjectsOf.get(p.id) ?? []).slice(0, 4);
  return `<li data-type=${typeOf(p)} data-d=${p.date.slice(0, 10)} data-y=${p.date.slice(0, 4)} data-k="${esc(norm(tkey(p)))}" data-g="${esc(subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other")}"><a href="${esc(p.link)}" data-id=${p.id}>${esc(p.title.replace(/\s+/g, " "))}</a> <span class=meta>${day(p.date)}</span>${subj.length ? `<p>${subj.map(([c]) => `<a href="${c.slug}.html">${esc(c.title)}</a>`).join(" · ")}</p>` : ""}</li>`;
};
const tkey = (p: Post) => plain(p.title).replace(/^\W+/, "");
const serTopic = (ps: Post[]) => { const c = new Map<string, number>(); for (const p of ps) { const g = subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other"; c.set(g, (c.get(g) ?? 0) + 1); } return [...c].sort((x, y) => y[1] - x[1])[0][0]; };
const serItems = seriesByDate.toReversed().map(([name, ps]) => seriesHtml([[name, ps]]).replace("<li class=serli ", `<li class=serli data-type=series data-d=${ps[0].date.slice(0, 10)} data-y=${ps[0].date.slice(0, 4)} data-k="${esc(norm(name.replace(/^\W+/, "")))}" data-g="${esc(serTopic(ps))}" `)).join("");
const artTypes = [["essay", "Essays"], ["series", "Series"], ["fireside", "Fireside"], ["short", "Short"], ["guest", "Guest"]] as const;
const artCfg = { topics: [...sections, "Other"] };
const artFilters = `<aside class=filters aria-label=Filters><div class=fdim><span class=fl>Group by</span><div class="fopts rgroup"><button type=button data-group="" aria-pressed=false>None</button><button type=button data-group=y aria-pressed=true class=active>Year</button><button type=button data-group=g aria-pressed=false>Topic</button></div></div><div class=fhd><b>Filters</b><button type=button class=fclear hidden>Clear all</button></div><div class=fdim><span class=fl>Type</span><div class=fopts>${[["all", "All"], ...artTypes].map(([k, l], i) => `<button type=button data-d=t data-v=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${k === "all" ? posts.length : k === "series" ? seriesList.length : typeCount.get(k)?.length ?? 0}</span></button>`).join("")}</div></div></aside>`;
const artDefault = years.toReversed().map((y) => `<h2>${y}</h2><ul class=plist>${posts.filter((p) => p.date.startsWith(y)).toReversed().map(postItem).join("")}</ul>`).join("");
const artClient = String.raw`const L=document.querySelector('.artlist'),q=document.querySelector('.psearch'),ft=document.querySelector('.ftoggle'),clear=document.querySelector('.fclear'),box=document.querySelector('.filters');const P=[...L.querySelectorAll('.plist > li')],S=[...document.querySelectorAll('.serpool > li')];let sort='new',group='y',type='all';const nr=t=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();const txt=e=>e._s??=nr(e.querySelector('a, .voir').textContent);const cmp={new:(a,b)=>b.dataset.d.localeCompare(a.dataset.d),old:(a,b)=>a.dataset.d.localeCompare(b.dataset.d),az:(a,b)=>a.dataset.k.localeCompare(b.dataset.k)};const render=()=>{const w=nr(q.value).split(' ').filter(Boolean);const pool=type==='series'?S:P.filter(e=>type==='all'||e.dataset.type===type);for(const b of box.querySelectorAll('button[data-d]')){const v=b.dataset.v,src=v==='series'?S:P.filter(e=>v==='all'||e.dataset.type===v);b.querySelector('.n').textContent=src.filter(e=>w.every(x=>txt(e).includes(x))).length}const keep=pool.filter(e=>w.every(x=>txt(e).includes(x))).sort(cmp[sort]);clear.hidden=type==='all';ft.lastChild.textContent=' Filters'+(type==='all'?'':' (1)');const out=[];const ul=es=>{const u=document.createElement('ul');u.className='plist';u.append(...es);return u};const h2=t=>{const h=document.createElement('h2');h.textContent=t;return h};if(group){const g=Map.groupBy(keep,e=>e.dataset[group]);const ks=group==='g'?C.topics.filter(k=>g.has(k)):[...g.keys()].sort((a,b)=>sort==='old'?a.localeCompare(b):b.localeCompare(a));for(const k of ks)out.push(h2(k),ul(g.get(k)))}else if(keep.length)out.push(ul(keep));if(!keep.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.push(p)}L.replaceChildren(...out)};const pick=(sel,attr,v)=>{for(const b of document.querySelectorAll(sel)){const on=b.dataset[attr]===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};const setType=v=>{type=v;pick('.filters button[data-d]','v',v)};box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.d){setType(b.dataset.v)}else if(b.parentElement.classList.contains('rgroup')){group=b.dataset.group;pick('.rgroup button','group',group)}else return;render()});clear.addEventListener('click',()=>{setType('all');render()});document.querySelector('.rsort').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;sort=b.dataset.sort;pick('.rsort button','sort',sort);render()});ft.addEventListener('click',()=>{const o=ft.getAttribute('aria-expanded')!=='true';ft.setAttribute('aria-expanded',o);ft.querySelector('.arrow').textContent=o?'▾':'▸';box.classList.toggle('open',o)});q.addEventListener('input',render);const h=decodeURIComponent(location.hash.slice(1)),hs=h&&S.find(e=>e.dataset.series===h);if(hs||new URLSearchParams(location.search).get('type')==='series'){setType('series');render()}if(hs)addEventListener('DOMContentLoaded',()=>{hs.querySelector('.voir').click();hs.scrollIntoView({block:'center'})})`;
await writeFile(
  new URL("site/articles.html", root),
  shell(
    "Article list · ACOUPedia",
    `<h1 class=sr>Article list</h1>
<p class=refintro>Every post on the blog since 2019, and the multi-part series summed up in a line each.</p>
<div class=refbar><input class=psearch type=search placeholder="Search post titles" aria-label="Search post titles" autocomplete=off><span class="segtog rsort"><button type=button data-sort=new aria-pressed=true class=active>Newest</button><button type=button data-sort=old aria-pressed=false>Oldest</button><button type=button data-sort=az aria-pressed=false>A–Z</button></span><button type=button class=ftoggle aria-expanded=false><span class=arrow>▸</span> Filters</button></div>
${artFilters}
<section class=artlist>${artDefault}</section><ul class=serpool hidden>${serItems}</ul>
<script>{const C=${JSON.stringify(artCfg)};${artClient}}</script>`,
    "articles.html",
  ),
);

const excerpt = (p: Post) => {
  const t = (p.paragraphs.find((x) => x.length > 160) ?? p.paragraphs[0] ?? "").replace(/\s+/g, " ").trim();
  return t.length > 340 ? t.slice(0, t.lastIndexOf(" ", 330)) + "…" : t;
};
await writeFile(new URL("site/posts.json", root), JSON.stringify(Object.fromEntries(posts.map((p) => [p.id, [p.title.replace(/\s+/g, " "), excerpt(p), "", [new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), guests[p.id] && `guest post by ${guests[p.id]}`].filter(Boolean).join(" · "), p.link]]))));
const inSeries = new Map(seriesList.flatMap(([name, ps]) => ps.map((p) => [p.id, name] as const)));
const short = /^(Gap Week|Fireside|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission)/i;
const pos = (d: string) => {
  const y = +d.slice(0, 4);
  return ((Date.parse(d) - Date.UTC(y, 0, 1)) / (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1))) * 100;
};
const dot = (p: Post, cls: string) => `<a class="${cls}" href="${esc(p.link)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}" style="left:${pos(p.date).toFixed(2)}%"></a>`;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grid = months.map((_, i) => `<i style="left:${((i / 12) * 100).toFixed(2)}%"></i>`).join("");
const vdot = (p: Post) => `<a class="d${inSeries.has(p.id) ? " s" : short.test(p.title) ? " o" : ""}" href="${esc(p.link)}" data-id=${p.id} aria-label="${esc(p.title.replace(/\s+/g, " "))}"></a>`;
const vertical = years
  .toReversed()
  .map((y) => {
    const ps = posts.filter((p) => p.date.startsWith(y));
    const starts = new Map(seriesList.map(([name, all]) => [all.find((p) => p.date.startsWith(y))?.id, name] as const).filter(([id]) => id != null));
    const rows = months
      .map((mo, i) => {
        const mp = ps.filter((p) => +p.date.slice(5, 7) === i + 1);
        if (!mp.length) return "";
        const labs = mp.filter((p) => starts.has(p.id)).map((p) => `<a class=vlab href="articles.html#${seriesId(starts.get(p.id)!)}">${esc(starts.get(p.id)!)}</a>`);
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
        return `<div class=ser style="--lane:${lane + 2}"><i class=span style="left:${start.toFixed(2)}%;width:${(end - start).toFixed(2)}%"></i>${sp.map((p) => dot(p, "d s")).join("")}<a class=lab href="articles.html#${seriesId(name)}" style="${right ? `left:${end.toFixed(2)}%` : `right:${(100 - start).toFixed(2)}%`}">${esc(name)}</a></div>`;
      })
      .join("");
    return `<section class=yr><h2>${y}</h2><div class=track style="--lanes:${lanes.length + 2}">${grid}<div class=ser style="--lane:0">${essays.map((p) => dot(p, "d")).join("")}</div><div class=ser style="--lane:1">${shorts.map((p) => dot(p, "d o")).join("")}</div>${rows}</div></section>`;
  })
  .join("");
await writeFile(
  new URL("site/timeline.html", root),
  shell(
    "Timeline · ACOUPedia",
    `<div class=wide><h1 class=sr>Timeline</h1>
<p class="meta legend"><span><span class="d"></span> essay</span><span><span class="d o"></span> short post</span><span><span class="d s"></span> series part</span></p>
<div class=frise><div class=months>${months.map((m, i) => `<span style="left:${((i / 12) * 100).toFixed(2)}%">${m}</span>`).join("")}</div>
${yearBlocks}</div><div class=vt>${vertical}</div></div>`,
    "timeline.html",
  ),
);

const refPosts: Record<string, [string, string, string]> = JSON.parse(await read("extract/posts.json"));
const periods: Record<string, string> = { prehistory: "Prehistory", "near-east": "Ancient Near East", greece: "Archaic and Classical Greece", hellenistic: "Hellenistic world", "roman-republic": "Roman Republic", "roman-empire": "Roman Empire", "late-antiquity": "Late Antiquity", medieval: "Middle Ages", "early-modern": "Early modern", "19th-century": "Nineteenth century", "world-wars": "World Wars", contemporary: "Contemporary", transhistorical: "Across periods", fiction: "Invented worlds" };
const periodOrder = Object.keys(periods);
const slugify = (t: string) => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const byDate = (hits: Hit[]) => [...hits].sort((x, y) => (refPosts[x.post]?.[1] ?? "").localeCompare(refPosts[y.post]?.[1] ?? ""));
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const pageOf = new Map<string, string>();
for (const c of built) pageOf.set(slugify(c.title), c.slug);
const conceptFor = (name: string) => pageOf.get(slugify(name)) ?? pageOf.get(slugify(name.replace(/^(the |battle of |siege of )/i, "")));
type RefEntry = { id: string; head: string; meta: string; hits: Hit[]; data: Record<string, string | number> };
type RefCat = [string, string];
const refEntry = (e: RefEntry, i: number) => `<div class=post id="${e.id}" data-i=${i} ${Object.entries(e.data).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ")}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${e.head}</span> <span class=meta>${e.meta}</span><ul hidden></ul></div>`;
const refLabels = ["Bibliography", "Names", "Glossary"];
const refDesc = ["Every book, article, ancient source, film and game cited.", "The people, places, wars and fictional worlds discussed.", "Technical and foreign terms used, and the expressions coined on the blog."];
const refClient = String.raw`const clear=document.querySelector('.fclear'),ft=document.querySelector('.ftoggle'),L=document.querySelector('.reflist'),E=[...L.querySelectorAll(':scope > .post')],q=document.querySelector('.psearch'),also=document.querySelector('.also');let sort=C.sorts[0],group=C.group0;const sel=Object.fromEntries(C.dims.map(d=>[d,'all']));const nr=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const head=(t,link)=>{const h=document.createElement('h2');h.textContent=t;if(link){const a=document.createElement('a');a.className='xl';a.href=link;a.textContent='in Bibliography ›';h.append(' ',a)}return h};const cmp={n:(a,b)=>b.dataset.n-a.dataset.n||a.dataset.a.localeCompare(b.dataset.a),a:(a,b)=>a.dataset.a.localeCompare(b.dataset.a)};const near=(a,b)=>{const k=a.length>=8?2:1;if(Math.abs(a.length-b.length)>k)return false;let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];let m=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));m=Math.min(m,c[j])}if(m>k)return false;p=c}return p[b.length]<=k};const hit=(s,w,fz)=>w.every(x=>s.includes(x)||fz&&x.length>=4&&s.split(' ').some(t=>near(x,t)));const render=()=>{const w=nr(q.value).split(' ').filter(Boolean);L.dataset.sort=sort;const ok=(e,skip)=>C.dims.every(d=>d===skip||sel[d]==='all'||e.dataset[d]===sel[d]),inType=e=>ok(e);{const base=w.length?E.filter(e=>hit(e.dataset.s,w,false)):E;for(const b of document.querySelectorAll('.filters button[data-d]')){const d=b.dataset.d,v=b.dataset.v,n=base.filter(e=>ok(e,d)&&(v==='all'||e.dataset[d]===v)).length;b.querySelector('.n').textContent=n.toLocaleString('en');b.classList.toggle('zero',!n)}}const act=C.dims.filter(d=>sel[d]!=='all');clear.hidden=!act.length;ft.lastChild.textContent=' Filters'+(act.length?' ('+act.length+')':'');let keep=E.filter(e=>inType(e)&&hit(e.dataset.s,w,false)),fuzzy=false;if(!keep.length&&w.length){keep=E.filter(e=>inType(e)&&hit(e.dataset.s,w,true));fuzzy=keep.length>0}const rk=e=>{if(!w.length)return 0;const t=e._t??=nr(e.querySelector('.voir').textContent);return w.every(x=>t.split(' ').some(y=>y.startsWith(x)))?0:w.every(x=>t.includes(x))?1:2};const by=(a,b)=>rk(a)-rk(b)||cmp[sort](a,b);const out=[];if(fuzzy){const p=document.createElement('p');p.className='meta';p.textContent='No exact match. Close spellings:';out.push(p)}const fic=sel.t==='fic'&&C.worlds,gk=fic||!group||sel[group]!=='all'?'':group;L.dataset.g=fic?'w':gk;if(fic){const g=Map.groupBy(keep,e=>e.dataset.w);for(const [k,es] of [...g].sort((a,b)=>b[1].reduce((s,e)=>s+ +e.dataset.n,0)-a[1].reduce((s,e)=>s+ +e.dataset.n,0))){out.push(head(k,'bibliography.html?q='+encodeURIComponent(k)));out.push(...es.sort(by))}}else{if(gk){const g=Map.groupBy(keep,e=>e.dataset[gk]||'');const ord=[...C.ax[gk].filter(k=>g.has(k)),...[...g.keys()].filter(k=>!C.ax[gk].includes(k))];for(const k of ord){const h=head(C.lab[gk][k]||'Other');h.id='grp-'+k;out.push(h,...g.get(k).sort(by))}}else out.push(...keep.sort(by))}if(!keep.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.push(p)}L.replaceChildren(...out);elsewhere(w)};const setSel=(d,v)=>{sel[d]=v;for(const b of document.querySelectorAll('.filters button[data-d="'+d+'"]')){const on=b.dataset.v===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};const setGroup=g=>{group=g;for(const b of document.querySelectorAll('.rgroup button')){const on=b.dataset.group===g;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}};document.querySelector('.filters').addEventListener('click',e=>{const b=e.target.closest('button[data-d]');if(b){setSel(b.dataset.d,b.dataset.v);if(b.dataset.d===group&&b.dataset.v!=='all')setGroup('');render()}});clear.addEventListener('click',()=>{for(const d of C.dims)setSel(d,'all');render()});document.querySelector('.rgroup').addEventListener('click',e=>{const b=e.target.closest('button');if(b){setGroup(b.dataset.group);render()}});ft.addEventListener('click',()=>{const o=ft.getAttribute('aria-expanded')!=='true';ft.setAttribute('aria-expanded',o);ft.querySelector('.arrow').textContent=o?'▾':'▸';document.querySelector('.filters').classList.toggle('open',o)});document.querySelector('.rsort').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;sort=b.dataset.sort;for(const x of b.parentElement.children){const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on)}render()});let X;const loadX=()=>X??=fetch('refsearch.json').then(r=>r.json());const elsewhere=async w=>{if(!w.length){also.hidden=true;return}const x=await loadX();if(nr(q.value).split(' ').filter(Boolean).join(' ')!==w.join(' '))return;const parts=[];x.forEach((list,i)=>{if(i===C.page)return;let n=list.filter(s=>hit(s,w,false)).length;if(!n)n=list.filter(s=>hit(s,w,true)).length;if(n){const a=document.createElement('a');a.href=C.files[i]+'?q='+encodeURIComponent(q.value);a.textContent=C.labels[i]+' ('+n+')';parts.push(a)}});also.replaceChildren();if(parts.length){also.append('Also in ');parts.forEach((a,i)=>{if(i)also.append(', ');also.append(a)});also.hidden=false}else also.hidden=true};q.addEventListener('input',render);q.addEventListener('focus',loadX,{once:true});let D;const load=()=>D??=fetch(C.data).then(r=>r.json());for(const ev of ['pointerover','touchstart','focusin'])L.addEventListener(ev,load,{once:true,passive:true});q.addEventListener('focus',load,{once:true});const fr=s=>encodeURIComponent(s).replace(/-/g,'%2D'),jump=(l,t)=>{const w=t.split(' ');return l+'#:~:text='+(w.length<=8?fr(t):fr(w.slice(0,4).join(' '))+','+fr(w.slice(-4).join(' ')))};const item=(d,id,qs)=>{const [ti,da,li]=d.posts[id]||['','',''];const l=document.createElement('li'),m=document.createElement('span'),s=document.createElement('span'),c=document.createElement('span');m.className='meta';m.textContent=da.slice(0,4);c.className='src';c.textContent=ti.replace(/^Collections: /,'');s.append(c);for(const [t,ref,rec] of qs){const b=document.createElement('span'),a=document.createElement('a');b.className='q';if(rec){const k=document.createElement('span');k.className='rec';k.textContent='recommends';b.append(k,' ')}b.append('“'+t+'”'+(ref?' ':''));if(ref){const r=document.createElement('span');r.className='meta';r.textContent=ref;b.append(r)}a.className='go';a.href=jump(li,t);a.dataset.id=id;a.target='_blank';a.rel='noopener';a.setAttribute('aria-label','Read in context');b.append(' ',a);s.append(b)}l.append(m,s);return l};L.addEventListener('click',async e=>{const v=e.target.closest('.post > .voir');if(!v)return;const p=v.parentElement,u=p.querySelector('ul');if(u.childElementCount)return;const d=await load();const groups=[];for(const [id,t,ref,rec] of d.hits[p.dataset.i]){const g=groups.at(-1);if(g&&g[0]===id)g[1].push([t,ref,rec]);else groups.push([id,[[t,ref,rec]]])}const hr=g=>g[1].some(x=>x[2])?1:0;groups.sort((a,b)=>hr(b)-hr(a));for(const g of groups)u.append(item(d,...g));window.paintRead?.(u)});const qp=new URLSearchParams(location.search).get('q');if(qp)q.value=qp;if(qp)render();addEventListener('DOMContentLoaded',()=>{const h=location.hash.slice(1),t=h&&document.getElementById(h);if(t){q.value='';for(const d of C.dims)setSel(d,'all');render();t.querySelector('.voir').click();t.scrollIntoView({block:'center'})}})`;
type Dim = { key: string; label: string; items: [string, string][]; group?: boolean };
const refPage = async (page: number, intro: string, sorts: [string, string][], dims: Dim[], entries: RefEntry[], extra: { worlds?: boolean } = {}) => {
  const by = (x: RefEntry, y: RefEntry) => String(x.data.a).localeCompare(String(y.data.a));
  entries = entries.toSorted(sorts[0][0] === "n" ? (x, y) => +y.data.n - +x.data.n || by(x, y) : by);
  const file = refPages[page], title = refLabels[page], data = file.replace(".html", ".json");
  const hits = entries.map((e) => byDate(e.hits).reverse().map((h) => [h.post, h.quote, h.ref && !h.quote.includes(h.ref) ? h.ref : "", ...(h.stance === "recommends" ? [1] : [])]));
  const used = [...new Set(hits.flat().map((h) => h[0] as number))];
  await writeFile(new URL(`site/${data}`, root), JSON.stringify({ posts: Object.fromEntries(used.map((id) => [id, refPosts[id]])), hits }));
  const live = dims.map((d) => ({ ...d, items: d.items.filter(([k]) => entries.some((e) => String(e.data[d.key]) === k)) }));
  const nOf = (d: string, k: string) => (k === "all" ? entries.length : entries.filter((e) => String(e.data[d]) === k).length).toLocaleString("en");
  const gdims = live.filter((d) => d.group);
  const filters = `<aside class=filters aria-label=Filters><div class=fdim><span class=fl>Group by</span><div class="fopts rgroup"><button type=button data-group="" aria-pressed=false>None</button>${gdims.map((d, i) => `<button type=button data-group=${d.key} aria-pressed=${!i}${i ? "" : " class=active"}>${d.label}</button>`).join("")}</div></div><div class=fhd><b>Filters</b><button type=button class=fclear hidden>Clear all</button></div>${live.map((d) => `<div class=fdim><span class=fl>${d.label}</span><div class=fopts>${[["all", "All"] as [string, string], ...d.items].map(([k, l], i) => `<button type=button data-d=${d.key} data-v=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${nOf(d.key, k)}</span></button>`).join("")}</div></div>`).join("")}</aside>`;
  const g0 = live[0], groups = g0.items.map(([k, l]) => [k, l, entries.filter((e) => String(e.data[g0.key]) === k)] as const);
  const order = new Map(entries.map((e, i) => [e, i]));
  const body = groups.map(([k, l, es]) => `<h2 id="grp-${k}">${l}</h2>` + es.map((e) => refEntry(e, order.get(e)!)).join("\n")).join("");
    const cfg = { page, files: refPages, labels: refLabels, data, sorts: sorts.map(([k]) => k), dims: live.map((d) => d.key), group0: g0.key, ax: Object.fromEntries(live.map((d) => [d.key, d.items.map(([k]) => k)])), lab: Object.fromEntries(live.map((d) => [d.key, Object.fromEntries(d.items)])), dl: Object.fromEntries(live.map((d) => [d.key, d.label])), worlds: !!extra.worlds };
  return writeFile(new URL(`site/${file}`, root), shell(`${title} · ACOUPedia`, `<h1 class=sr>${title}</h1>
<p class=refintro>${intro}</p>
<div class=refbar><input class=psearch type=search placeholder="Search the ${title.toLowerCase()}" aria-label="Search the ${title.toLowerCase()}" autocomplete=off><span class="segtog rsort">${sorts.map(([k, l], i) => `<button type=button data-sort=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l}</button>`).join("")}</span></div>
<button type=button class=ftoggle aria-expanded=false><span class=arrow>▸</span> Filters</button>
${filters}
<p class="meta also" hidden></p>
<section class="mentions reflist" data-g=${g0.key}>${body}</section>
<script>{const C=${JSON.stringify(cfg)};${refClient}}</script>`, file));
};
const workFam = (k: string) => (["book", "article", "document"].includes(k) ? "sch" : k === "ancient" ? "anc" : ["fiction", "film", "tv", "game"].includes(k) ? "fic" : "oth");
const media: [string, string, string][] = [["book", "Books", "book"], ["article", "Articles", "article"], ["blog", "Blog posts", "blog post"], ["podcast", "Podcasts", "podcast"], ["video", "Videos", "video"], ["website", "Websites", "website"], ["ancient", "Ancient & medieval sources", "source"], ["document", "Documents", "document"], ["fiction", "Novels", "novel"], ["film", "Films", "film"], ["tv", "TV", "TV"], ["game", "Games", "game"], ["other", "Other", "other"]];
const mediumAt = new Map(media.map(([k], i) => [k, i]));
const byAuthor = Map.groupBy(ref.works, (w) => w.author ?? "");
const works: RefEntry[] = ref.works.map((w) => {
  const n = postCount(w), au = w.by ?? "";
  const ap = conceptFor(au);
  return { id: "w-" + slugify(w.key), head: `<i>${esc(w.title)}</i>`, hits: w.hits,
    meta: `<span class=kindl>${media[mediumAt.get(w.medium) ?? 12][2]} · </span>` + [[ap ? `<a href=${ap}.html>${esc(au)}</a>` : esc(au), w.year].filter(Boolean).join(", "), plural(n, "post"), w.recommended ? "recommended" : ""].filter(Boolean).join(" · "),
    data: { n, a: norm(w.title.replace(/^(the|a|an) /i, "")), t: mediumAt.has(w.medium) ? w.medium : "other", x: w.period, f: w.recommended ? 1 : 0, s: norm(`${w.title} ${au} ${w.year ?? ""}`) } };
});
await refPage(0, refDesc[0], [["a", "A–Z"], ["n", "Most cited"]],
  [{ key: "t", label: "Type", items: media.map(([k, l]) => [k, l]), group: true }, { key: "x", label: "Period", items: periodOrder.map((k) => [k, periods[k]]), group: true }, { key: "f", label: "Recommended", items: [["1", "Recommended only"]] }], works);
const worlds: [string, string][] = [["roman", "Roman"], ["greek", "Greek"], ["other", "Other ancient"], ["medieval", "Medieval"], ["modern", "Modern"], ["general", "Across periods"], ["fiction", "Fiction"]];
const nameCats: RefCat[] = [["all", "All"], ["figure", "Historical figures"], ["state", "Peoples & states"], ["place", "Places"], ["institution", "Institutions"], ["event", "Wars & events"], ["myth", "Gods & myth"], ["fiction", "Fictional worlds"], ["cat", "Cats"], ["other", "Other"]];
const catLabel = Object.fromEntries(nameCats);
const authors = new Set(ref.works.map((w) => slugify(w.author ?? "")).filter(Boolean));
const names: RefEntry[] = ref.names.map((e) => {
  const n = postCount(e), page = conceptFor(e.name);
  const links = [page ? `<a class=xl href=${page}.html>page ›</a>` : "", e.cat === "figure" && authors.has(slugify(e.name)) ? `<a class=xl href="bibliography.html?q=${encodeURIComponent(e.name)}">works ›</a>` : ""].filter(Boolean);
  const desc = e.cat === "fiction" ? [e.sub, e.desc].filter(Boolean).join(", ") : e.desc;
  return { id: "n-" + slugify(e.key), head: esc(e.name), hits: e.hits,
    meta: [esc(desc), `<span class=catl>${esc(catLabel[e.cat] ?? "Other")}</span>`, plural(n, "post"), ...links].filter(Boolean).join(" · "),
    data: { n, a: norm(e.name.replace(/^(the|battle of|siege of) /i, "")), t: e.cat === "fiction" ? "fic" : e.cat, x: e.world, w: e.work ?? "Other works", s: norm(`${e.name} ${e.desc} ${e.work ?? ""}`) } };
});
await refPage(1, refDesc[1],
  [["a", "A–Z"], ["n", "Most cited"]], [{ key: "t", label: "Category", items: nameCats.slice(1).map(([k, l]) => [k === "fiction" ? "fic" : k, l]), group: true }, { key: "x", label: "World", items: worlds, group: true }], names, { worlds: true });
const terms: RefEntry[] = ref.terms.map((e) => {
  const n = postCount(e), page = conceptFor(e.term);
  return { id: "g-" + slugify(e.key), head: isForeign(e) ? `<i>${esc(e.term)}</i>` : esc(e.term), hits: e.hits,
    meta: [esc(e.gloss), e.kind === "foreign" && e.lang !== "English" ? esc(e.lang) : "", e.kind === "coined" ? "coined by Devereaux" : "", `${plural(e.hits.length, "passage")} in ${plural(n, "post")}`, page ? `<a class=xl href=${page}.html>page ›</a>` : ""].filter(Boolean).join(" · "),
    data: { n, a: norm(e.term.replace(/^(the|a) /i, "")), t: e.domain, x: e.world, o: e.kind, s: norm(`${e.term} ${e.gloss}`) } };
});
await refPage(2, refDesc[2],
  [["a", "A–Z"], ["n", "Most cited"]], [{ key: "t", label: "Domain", items: [["military", "Military"], ["politics", "Politics & law"], ["society", "Economy & society"], ["religion", "Religion"], ["scholarship", "Scholarship & method"]], group: true }, { key: "x", label: "World", items: worlds.filter(([k]) => k !== "fiction"), group: true }, { key: "o", label: "Origin", items: [["foreign", "Foreign"], ["technical", "English"], ["coined", "Coined by Devereaux"]], group: true }], terms);
await writeFile(new URL("site/refsearch.json", root), JSON.stringify([works, names, terms].map((l) => l.map((e) => e.data.s))));

console.log(`${built.length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
