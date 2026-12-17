import { readdir, readFile, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { guests, jumpLink, type Concept, type Mention, type Post } from "./corpus";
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
  return out.join("\n");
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
  return `<section class="mentions drinks"><h2 id="drinking-game">Drinking game</h2><p>Devereaux flags his references to Clausewitz with “(drink!)”, a drinking game for his readers. Played through the whole blog, it comes to <b>${drinks.length} drinks</b> in ${new Set(drinks.map((d) => d.post)).size} posts, from <a href="${esc(first.link)}" data-id=${first.post}>${esc(first.title.replace(/^Collections: /, ""))}</a> (${month(first.date)}) to ${month(last.date)}. He does not mark every one: of a glossary of military terms he wrote “just be drinking for the whole glossary, more or less.”</p><div class=post><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>All ${drinks.length} drinks</span><ul hidden>${items}</ul></div></section>`;
};

const nav = [
  ["index.html", "Contents"],
  ["timeline.html", "Timeline"],
  ["series.html", "Series"],
  ["articles.html", "<span class=w>Article list</span><span class=m>Articles</span>"],
  ["bibliography.html", "Index"],
];
const refPages = ["bibliography.html", "names.html", "glossary.html"];
const external = (html: string) => html.replace(/<a ([^>]*?)href="(https?:)/g, '<a $1target=_blank rel=noopener href="$2');
const shell = (title: string, main: string, here = "") => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=icon href=favicon.svg type="image/svg+xml">
<title>${esc(title)}</title><link rel=stylesheet href="wiki.css?v=${cssVersion}">
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
</head><body><nav class=bar><a class=brand href=index.html>ACOUPedia</a><span class=spacer></span>${nav.map(([href, label]) => `<a href=${href}${href === here || (href === "bibliography.html" && refPages.includes(here)) ? " aria-current=page" : ""}>${label}</a>`).join("")}</nav><main>${external(main)}</main>
<button class=theme type=button aria-label="Toggle dark mode">☀️</button>
<script>document.querySelector('.theme').addEventListener('click',()=>{const r=document.documentElement,d=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches,t=d?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('acoup-wiki:theme',t)}catch{}});document.addEventListener('click',e=>{const v=e.target.closest('.voir');if(!v||e.target.closest('a'))return;const o=v.getAttribute('aria-expanded')!=='true';v.setAttribute('aria-expanded',o);v.querySelector('.arrow').textContent=o?'▾':'▸';v.parentElement.querySelector('ul').hidden=!o});document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('voir'))e.target.click()})</script>
<script>{const h=decodeURIComponent(location.hash.slice(1)),p=h&&[...document.querySelectorAll('.view:not([hidden]) [data-series]')].find(e=>e.dataset.series===h);if(p){p.querySelector('.voir').click();p.scrollIntoView({block:'center'})}}</script>
<script>{const f=document.querySelector('.filt'),q=document.querySelector('.psearch');if(f||q){const norm=t=>t.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();let t='all';const apply=()=>{const w=q?norm(q.value).split(' ').filter(Boolean):[];for(const li of document.querySelectorAll('.plist li')){const s=li._s??=norm(li.querySelector('a')?.textContent??'');li.hidden=(t!=='all'&&li.dataset.type!==t)||!w.every(x=>s.includes(x))}for(const sec of document.querySelectorAll('.view section'))sec.hidden=!sec.querySelector('.plist li:not([hidden])')};f?.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;for(const x of b.parentElement.children){const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on)}t=b.dataset.type;apply()});q?.addEventListener('input',apply)}}</script>
<script>{const toc=document.querySelector('.toc');if(toc){const ls=[...toc.querySelectorAll('a')],hs=ls.map(a=>document.getElementById(a.hash.slice(1)));let f=0;const mark=()=>{f=0;let i=-1;hs.forEach((h,j)=>{if(h&&h.getBoundingClientRect().top<innerHeight*0.3)i=j});ls.forEach((a,j)=>a.toggleAttribute('aria-current',j===i))};addEventListener('scroll',()=>{if(!f)f=requestAnimationFrame(mark)},{passive:true});mark()}}</script>
<script>{const K='acoup-wiki:read';let read;try{read=new Set(JSON.parse(localStorage.getItem(K)||'[]'))}catch{read=new Set}let seen;try{seen=new Set(JSON.parse(localStorage.getItem(K+'-pages')||'[]'))}catch{seen=new Set}if(document.querySelector('article[data-re]')){seen.add(location.pathname.split('/').pop().replace(/[.]html$/,''));try{localStorage.setItem(K+'-pages',JSON.stringify([...seen]))}catch{}}const paint=r=>{for(const a of r.querySelectorAll('a[data-id]'))if(read.has(a.dataset.id)){a.classList.add('read');a.closest('.plist li')?.classList.add('read')}for(const a of r.querySelectorAll('.parts a,.links a,.results a,.start-list p a,.lead a'))if(seen.has(a.getAttribute('href').replace(/[.]html$/,''))){a.classList.add('seen');a.closest('.results li')?.classList.add('read')}};paint(document);document.addEventListener('click',e=>{const a=e.target.closest?.('a[data-id]');if(!a||e.defaultPrevented)return;read.add(a.dataset.id);try{localStorage.setItem(K,JSON.stringify([...read]))}catch{}for(const x of document.querySelectorAll('a[data-id="'+a.dataset.id+'"]')){x.classList.add('read');x.closest('.plist li')?.classList.add('read')}});window.paintRead=paint}</script>
<script>{const q=document.querySelector('.search');if(q){const out=document.querySelector('.results'),parts=document.querySelector('.parts');let idx;const norm=t=>t.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();const load=()=>idx??=Promise.all([fetch('previews.json').then(r=>r.json()),fetch('posts.json').then(r=>r.json())]).then(([pv,po])=>({subj:Object.entries(pv).map(([slug,d])=>({slug,d,t:norm(d[0]),s:norm(d[1])})),posts:Object.entries(po).reverse().map(([id,d])=>({id,d,t:norm(d[0])}))}));const li=(href,title,meta,text,id)=>{const l=document.createElement('li'),a=document.createElement('a');a.href=href;a.textContent=title;if(id){a.dataset.id=id;a.target='_blank';a.rel='noopener'}l.append(a);if(meta){const m=document.createElement('span');m.className='meta';m.textContent=' '+meta;l.append(' ',m)}if(text){const p=document.createElement('p');p.textContent=text;l.append(p)}return l};const head=t=>{const h=document.createElement('h2');h.textContent=t;return h};q.addEventListener('focus',load,{once:true});q.addEventListener('input',async()=>{const w=norm(q.value).split(' ').filter(Boolean);if(!w.length){out.hidden=true;parts.hidden=false;return}const {subj,posts}=await load();const has=t=>w.every(x=>t.includes(x));const S=subj.filter(x=>has(x.t)).concat(subj.filter(x=>!has(x.t)&&has(x.s))),P=posts.filter(x=>has(x.t));out.replaceChildren();if(S.length){const u=document.createElement('ul');u.className='plist';u.append(...S.map(x=>li(x.slug+'.html',x.d[0],x.d[2],x.d[1])));out.append(head('Subjects'),u)}if(P.length){const u=document.createElement('ul');u.className='plist';u.append(...P.slice(0,80).map(x=>li(x.d[4],x.d[0],x.d[3],'',x.id)));out.append(head('Posts'+(P.length>80?' (first 80 of '+P.length+')':'')),u)}if(!S.length&&!P.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.append(p)}window.paintRead?.(out);out.hidden=false;parts.hidden=true})}}</script>
<script>{let m,pj,c,t,h,last;const touch=!matchMedia('(hover:hover)').matches;const card=document.createElement('div');card.className='preview';card.hidden=true;document.body.append(card);const close=()=>{clearTimeout(t);card.hidden=true;c=null};const hide=()=>{clearTimeout(t);h=setTimeout(close,200)};card.addEventListener('mouseenter',()=>clearTimeout(h));card.addEventListener('mouseleave',hide);const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;return e};const link=(a,text)=>{const l=el('a','more',text);l.href=a.href;if(a.dataset.id)l.dataset.id=a.dataset.id;if(a.target)l.target='_blank',l.rel='noopener';return l};const data=async a=>{if(a.dataset.s)return null;if(a.dataset.id){pj??=fetch('posts.json').then(r=>r.json());return(await pj)[a.dataset.id]}m??=fetch('previews.json').then(r=>r.json());return(await m)[a.getAttribute('href').slice(0,-5)]};const show=(a,d)=>{if(c!==a)return;clearTimeout(h);card.replaceChildren();card.classList.toggle('quote',!d);if(d){card.append(el('b','',d[0]),...(d[3]?[el('span','meta date',d[3])]:[]),el('p','',d[1]),...(d[2]?[el('span','meta',d[2])]:[]));if(touch)card.append(link(a,'Open ›'))}else{const q=el('p','','');const ar=a.closest('article');const re=new RegExp(ar.dataset.re,ar.dataset.fl);let i=0;for(const x of a.dataset.s.matchAll(re)){if(!x[0])continue;q.append(a.dataset.s.slice(i,x.index),el('b','',x[0]));i=x.index+x[0].length}q.append(a.dataset.s.slice(i));card.append(q,el('span','meta',a.dataset.p),link(a,'Read in context ›'))}card.hidden=false;const r=a.getBoundingClientRect();card.style.left=Math.max(8,Math.min(r.left,innerWidth-card.offsetWidth-8))+scrollX+'px';card.style.top=r.bottom+scrollY+6+'px'};const target=e=>e.target.closest?.('main a[href$=".html"],article a.cite,main a[data-id]');if(!touch)document.addEventListener('mouseover',async e=>{const a=target(e);if(!a||a===c)return;clearTimeout(h);clearTimeout(t);const d=await data(a);if(!d&&!a.dataset.s)return;t=setTimeout(()=>{c=a;show(a,d)},350);a.addEventListener('mouseleave',hide,{once:true})});document.addEventListener('click',async e=>{const a=target(e);if(touch&&a&&a!==c&&!a.closest('.parts')){e.preventDefault();c=a;const d=await data(a);if(d||a.dataset.s)show(a,d);return}if(a?.matches('article a.cite')){e.preventDefault();close();last=a;location.hash='n'+a.textContent}else if(e.target.closest?.('.notes .back')&&last?.textContent===e.target.textContent){e.preventDefault();location.hash=last.id}else if(!e.target.closest?.('.preview'))close()})}</script>
<script>document.querySelector('.segtog:not(.filt)')?.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.dir&&b.classList.contains('active'))d.dir=d.dir==='0'?'1':'0';if(d.dir){b.querySelector('.dir').textContent=d.dir==='0'?'↓':'↑';b.title=d['t'+d.dir]}for(const x of document.querySelectorAll('.segtog:not(.filt) button')){const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on)}const v=d.dir?d.sort+'-'+d.dir:d.sort;for(const w of document.querySelectorAll('.view'))w.hidden=w.dataset.view!==v})</script>
</body></html>
`;

await rm(new URL("site/", root), { recursive: true, force: true });
await mkdir(new URL("site/", root), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("site/wiki.css", root));
await copyFile(new URL("src/favicon.svg", root), new URL("site/favicon.svg", root));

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
  .map(([name, ps]) => `<div class=post data-series=${seriesId(name)}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${esc(name)}</span> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span>${seriesSummary[name] ? `<p class=sum>${esc(seriesSummary[name])}</p>` : ""}<ul hidden>${ps.map((p) => `<li><a href="${esc(p.link)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></div>`)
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
    "ACOUPedia",
    `<div class=home><h1>ACOUPedia</h1><p class=summary>An encyclopedia of ${bret}’s ideas on ${blog}. An unofficial fan tribute, not affiliated with or endorsed by ${bret}. Built with the help of artificial intelligence and reviewed by <a href="https://sylve.org">Sylve Chevet</a>.</p>
<nav class=cards>${[
  ["start.html", "Start here", "New to the blog? Eight series that carry most of its big ideas, in reading order."],
  ["timeline.html", "Timeline", "Every post since 2019 on one chart, with each series laid out as it ran."],
  ["series.html", "Series", `The ${series.size} multi-part series, each summed up in a line, parts in order.`],
  ["articles.html", "Article list", `All ${posts.length} posts, to search by title, filter by type and sort.`],
  ["bibliography.html", "Index", "Every work he cites, the people, battles and places he discusses, and the terms he explains."],
].map(([href, t, d]) => `<a href=${href}><b>${t}</b><span>${d}</span></a>`).join("")}</nav>
<input class=search type=search placeholder="Search subjects and posts" aria-label="Search subjects and posts" autocomplete=off><div class=results hidden></div>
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
<ol class=start-list>${startHere.filter(([name]) => series.has(name)).map(([name, slug, why]) => { const ps = series.get(name)!; return `<li><a class=name href="series.html#${seriesId(name)}">${esc(name)}</a> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span> <a class=go href="${esc(ps[0].link)}" data-id=${ps[0].id} aria-label="Open part I"></a><p>${esc(why)} <a href="${slug}.html">${esc(titles.get(slug)!)}</a></p></li>`; }).join("")}</ol>`,
    "start.html",
  ),
);
await writeFile(
  new URL("site/series.html", root),
  shell("Series · ACOUPedia", `<h1 class=sr>Series</h1>${sorter([["az", "A–Z", [[seriesHtml(seriesAz), "A to Z"], [seriesHtml(seriesAz.toReversed()), "Z to A"]]], ["chrono", "Chronological", [[seriesHtml(seriesByDate.toReversed()), "Most recent first"], [seriesHtml(seriesByDate), "Oldest first"]]]], "chrono")}`, "series.html"),
);
const subjectsOf = new Map<number, [Built, number][]>();
for (const c of built) for (const [id, ms] of Map.groupBy(c.mentionList, (m) => m.post)) (subjectsOf.get(id) ?? subjectsOf.set(id, []).get(id)!).push([c, ms.length]);
for (const l of subjectsOf.values()) l.sort((a, b) => b[1] - a[1]);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const types = [["all", "All"], ["essay", "Essays"], ["series", "Series"], ["fireside", "Fireside"], ["short", "Short"], ["guest", "Guest"]] as const;
const typeOf = (p: Post) => guests[p.id] ? "guest" : seriesOf.has(p.id) ? "series" : /^Fireside/i.test(p.title) ? "fireside" : /^(Gap Week|Miscellan|New Acquisitions|Referenda|Meet a Historian|Intermission|Things You Might)|Hiatus/i.test(p.title.trim()) ? "short" : "essay";
const typeCount = Map.groupBy(posts, typeOf);
const filter = `<span class="segtog filt">${types.map(([k, label]) => `<button type=button data-type=${k} aria-pressed=${k === "all"}${k === "all" ? " class=active" : ""}>${label} <span class=n>${k === "all" ? posts.length : typeCount.get(k)?.length ?? 0}</span></button>`).join("")}</span>`;
const postItem = (p: Post) => {
  const subj = (subjectsOf.get(p.id) ?? []).slice(0, 4);
  return `<li data-type=${typeOf(p)}><a href="${esc(p.link)}" data-id=${p.id}>${esc(p.title.replace(/\s+/g, " "))}</a> <span class=meta>${day(p.date)}</span>${subj.length ? `<p>${subj.map(([c]) => `<a href="${c.slug}.html">${esc(c.title)}</a>`).join(" · ")}</p>` : ""}</li>`;
};
const plist = (ps: Post[]) => `<ul class=plist>${ps.map(postItem).join("")}</ul>`;
const byYear = (ys: string[], newest: boolean) => ys.map((y) => { const ps = posts.filter((p) => p.date.startsWith(y)); return `<section><h2>${y}</h2>${plist(newest ? ps.toReversed() : ps)}</section>`; }).join("");
const byTitle = posts.toSorted((x, y) => plain(x.title).replace(/^\W+/, "").localeCompare(plain(y.title).replace(/^\W+/, "")));
const topicOf = Map.groupBy(posts.toReversed(), (p) => subjectsOf.get(p.id)?.[0]?.[0].group ?? "Other");
const views: Sort[] = [
  ["chrono", "Chronological", [[byYear(years.toReversed(), true), "Most recent first"], [byYear(years, false), "Oldest first"]]],
  ["az", "A–Z", [[plist(byTitle), "A to Z"], [plist(byTitle.toReversed()), "Z to A"]]],
  ["topic", "By topic", [[[...sections, "Other"].filter((g) => topicOf.has(g)).map((g) => `<section><h2>${esc(g)}</h2>${plist(topicOf.get(g)!)}</section>`).join("")]]],
];
await writeFile(
  new URL("site/articles.html", root),
  shell(
    "Article list · ACOUPedia",
    `<h1 class=sr>Article list</h1>
<input class=psearch type=search placeholder="Search post titles" aria-label="Search post titles" autocomplete=off>
${sorter(views, "chrono").replace("</span>\n", "</span>\n" + filter + "\n")}`,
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
        const labs = mp.filter((p) => starts.has(p.id)).map((p) => `<a class=vlab href="series.html#${seriesId(starts.get(p.id)!)}">${esc(starts.get(p.id)!)}</a>`);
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
        return `<div class=ser style="--lane:${lane + 2}"><i class=span style="left:${start.toFixed(2)}%;width:${(end - start).toFixed(2)}%"></i>${sp.map((p) => dot(p, "d s")).join("")}<a class=lab href="series.html#${seriesId(name)}" style="${right ? `left:${end.toFixed(2)}%` : `right:${(100 - start).toFixed(2)}%`}">${esc(name)}</a></div>`;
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

const ref = await loadReference(new URL("extract/", root));
const refPosts: Record<string, [string, string, string]> = JSON.parse(await read("extract/posts.json"));
const periods: Record<string, string> = { prehistory: "Prehistory", "near-east": "Ancient Near East", greece: "Archaic and Classical Greece", hellenistic: "Hellenistic world", "roman-republic": "Roman Republic", "roman-empire": "Roman Empire", "late-antiquity": "Late Antiquity", medieval: "Middle Ages", "early-modern": "Early modern", "19th-century": "Nineteenth century", "world-wars": "World Wars", contemporary: "Contemporary", transhistorical: "Across periods", fiction: "Invented worlds" };
const periodOrder = Object.keys(periods);
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const byDate = (hits: Hit[]) => [...hits].sort((x, y) => (refPosts[x.post]?.[1] ?? "").localeCompare(refPosts[y.post]?.[1] ?? ""));
type RefEntry = { head: string; meta: string; hits: Hit[]; data: Record<string, string | number> };
const refEntry = (e: RefEntry, i: number) => `<div class=post data-i=${i} ${Object.entries(e.data).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(" ")}><span class=voir role=button tabindex=0 aria-expanded=false><span class=arrow>▸</span>${e.head}</span> <span class=meta>${e.meta}</span><ul hidden></ul></div>`;
const refPage = async (file: string, title: string, intro: string, sorts: [string, string][], filters: [string, string, number][], entries: RefEntry[]) => {
  const data = file.replace(".html", ".json");
  const hits = entries.map((e) => byDate(e.hits).map((h) => [h.post, h.quote, h.ref && !h.quote.includes(h.ref) ? h.ref : ""]));
  const used = [...new Set(hits.flat().map((h) => h[0] as number))];
  await writeFile(new URL(`site/${data}`, root), JSON.stringify({ posts: Object.fromEntries(used.map((id) => [id, refPosts[id]])), hits }));
  return writeFile(new URL(`site/${file}`, root), shell(`${title} · ACOUPedia`, `<h1 class=sr>${title}</h1>
<nav class=refnav>${refPages.map((p, i) => `<a href=${p}${p === file ? " aria-current=page" : ""}>${["Bibliography", "Names", "Glossary"][i]}</a>`).join("")}</nav>
<p class=refintro>${intro}</p>
<input class=psearch type=search placeholder="Search ${title.toLowerCase()}" aria-label="Search ${title.toLowerCase()}" autocomplete=off>
<span class="segtog rsort">${sorts.map(([k, l], i) => `<button type=button data-sort=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l}</button>`).join("")}</span>
<span class="segtog filt">${filters.map(([k, l, n], i) => `<button type=button data-type=${k} aria-pressed=${!i}${i ? "" : " class=active"}>${l} <span class=n>${n}</span></button>`).join("")}</span>
<section class="mentions reflist">${entries.map(refEntry).join("\n")}</section>
<script>{const L=document.querySelector('.reflist'),E=[...L.children],q=document.querySelector('.psearch'),P=${JSON.stringify(periods)},T=${JSON.stringify(Object.fromEntries(titles))};let sort=${JSON.stringify(sorts[0][0])},type='all';const nr=t=>t.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();const lab={p:k=>P[k]||'Other',o:k=>T[k]||'Other topics',g:k=>k};const render=()=>{const w=nr(q.value).split(' ').filter(Boolean);const keep=E.filter(e=>(type==='all'||e.dataset.t===type||(type==='rec'&&e.dataset.r==='1'))&&w.every(x=>e.dataset.s.includes(x)));const cmp={n:(a,b)=>b.dataset.n-a.dataset.n||a.dataset.a.localeCompare(b.dataset.a),a:(a,b)=>a.dataset.a.localeCompare(b.dataset.a),p:(a,b)=>a.dataset.po-b.dataset.po||b.dataset.n-a.dataset.n,o:(a,b)=>(T[a.dataset.o]||'~').localeCompare(T[b.dataset.o]||'~')||b.dataset.n-a.dataset.n,g:(a,b)=>a.dataset.g.localeCompare(b.dataset.g)||a.dataset.a.localeCompare(b.dataset.a)}[sort];keep.sort(cmp);const out=[];let last;const key={p:'p',o:'o',g:'gl'}[sort];for(const e of keep){if(key){const k=e.dataset[key]||'';if(k!==last){const h=document.createElement('h2');h.textContent=lab[sort](sort==='g'?k:e.dataset[sort]);out.push(h);last=k}}out.push(e)}if(!keep.length){const p=document.createElement('p');p.className='meta';p.textContent='Nothing matches.';out.push(p)}L.replaceChildren(...out)};document.querySelector('.rsort').addEventListener('click',e=>{const b=e.target.closest('button');if(b){sort=b.dataset.sort;render()}});document.querySelector('.filt').addEventListener('click',e=>{const b=e.target.closest('button');if(b){type=b.dataset.type;render()}});q.addEventListener('input',render);let D;const fr=s=>encodeURIComponent(s).replace(/-/g,'%2D'),jump=(l,t)=>{const w=t.split(' ');return l+'#:~:text='+(w.length<=8?fr(t):fr(w.slice(0,4).join(' '))+','+fr(w.slice(-4).join(' ')))};L.addEventListener('click',async e=>{const v=e.target.closest('.voir');if(!v)return;const p=v.parentElement,u=p.querySelector('ul');if(u.childElementCount)return;D??=fetch(${JSON.stringify(data)}).then(r=>r.json());const d=await D;for(const [id,t,ref] of d.hits[p.dataset.i]){const [ti,da,li]=d.posts[id]||['','',''];const l=document.createElement('li'),m=document.createElement('span'),s=document.createElement('span'),a=document.createElement('a'),c=document.createElement('span');m.className='meta';m.textContent=da.slice(0,4);s.textContent='“'+t+'”'+(ref?' ':'');if(ref){const r=document.createElement('span');r.className='meta';r.textContent=ref;s.append(r)}a.className='go';a.href=jump(li,t);a.dataset.id=id;a.target='_blank';a.rel='noopener';a.setAttribute('aria-label','Read in context');c.className='src';c.textContent=ti.replace(/^Collections: /,'');s.append(' ',a,' ',c);l.append(m,s);u.append(l)}window.paintRead?.(u)});render()}</script>`, file));
};
const workFam = (k: string) => (["book", "article", "document", "other"].includes(k) ? "sch" : k === "ancient" ? "anc" : "fic");
const byAuthor = Map.groupBy(ref.works, (w) => w.author ?? "");
const works = ref.works.map((w) => {
  const n = postCount(w), au = w.author ?? "";
  const sur = au.split(/,| and | & |\(/)[0].trim().split(" ").at(-1) ?? "";
  return { head: `<i>${esc(w.title)}</i>`, meta: [[au, w.year].filter(Boolean).join(", "), `${n} post${n > 1 ? "s" : ""}`, w.recommended ? "recommended" : ""].filter(Boolean).map(esc).join(" · "), hits: w.hits,
    data: { n, a: norm(sur + " " + w.title), t: workFam(w.kind), r: w.recommended ? 1 : 0, p: w.period, po: periodOrder.indexOf(w.period) + 1 || 99, o: w.topic ?? "", g: au ? norm(sur + " " + au) : "~", gl: !au ? "Anonymous" : byAuthor.get(au)!.length > 1 ? au : (norm(sur)[0] ?? "").toUpperCase(), s: norm(`${w.title} ${au} ${w.year ?? ""}`) } };
});
await refPage("bibliography.html", "Bibliography", `Every work ${bret} cites on ${blog}: modern scholarship, ancient and medieval sources, novels, films, shows and games. Unfold a work to read each passage.`,
  [["n", "Most cited"], ["g", "By author"], ["p", "By period"], ["o", "By topic"]],
  [["all", "All", works.length], ["rec", "Recommended", works.filter((w) => w.data.r).length], ["sch", "Scholarship", works.filter((w) => w.data.t === "sch").length], ["anc", "Ancient", works.filter((w) => w.data.t === "anc").length], ["fic", "Fiction", works.filter((w) => w.data.t === "fic").length]],
  works);
const nameFam = (t: string) => (t === "person" ? "per" : ["battle", "war"].includes(t) ? "bat" : ["place", "people", "institution"].includes(t) ? "pla" : ["character", "fictional-people"].includes(t) ? "fic" : "oth");
const names = ref.names.map((e) => {
  const n = postCount(e);
  return { head: esc(e.name), meta: [e.desc + (e.work && !e.desc.includes(e.work) ? `, ${e.work}` : ""), `${n} post${n > 1 ? "s" : ""}`].map(esc).join(" · "), hits: e.hits,
    data: { n, a: norm(e.name.replace(/^(the|battle of|siege of) /i, "")), t: nameFam(e.type), p: e.period, po: periodOrder.indexOf(e.period) + 1 || 99, s: norm(`${e.name} ${e.desc} ${e.work ?? ""}`) } };
});
await refPage("names.html", "Names", `The people, battles, wars, places, peoples and fictional characters ${bret} writes about, and his cats.`,
  [["n", "Most cited"], ["a", "A–Z"], ["p", "By period"]],
  [["all", "All", names.length], ["per", "People", names.filter((x) => x.data.t === "per").length], ["bat", "Battles", names.filter((x) => x.data.t === "bat").length], ["pla", "Places", names.filter((x) => x.data.t === "pla").length], ["fic", "Fiction", names.filter((x) => x.data.t === "fic").length], ["oth", "Other", names.filter((x) => x.data.t === "oth").length]],
  names);
const terms = ref.terms.map((e) => {
  const n = postCount(e);
  return { head: esc(e.term), meta: [e.gloss, e.lang !== "English" ? e.lang : "", e.coined ? "coined by Devereaux" : ""].filter(Boolean).map(esc).join(" · "), hits: e.hits,
    data: { n, a: norm(e.term.replace(/^(the|a) /i, "")), t: e.coined ? "coi" : "ter", s: norm(`${e.term} ${e.gloss}`) } };
});
await refPage("glossary.html", "Glossary", `Technical and foreign terms ${bret} explains, and the expressions he coined.`,
  [["a", "A–Z"], ["n", "Most used"]],
  [["all", "All", terms.length], ["coi", "Coined by Devereaux", terms.filter((x) => x.data.t === "coi").length], ["ter", "Terms", terms.filter((x) => x.data.t === "ter").length]],
  terms);

console.log(`${built.length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
