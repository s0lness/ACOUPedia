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
      return `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false>▸ <a href="${esc(first.link)}">${esc(first.title.replace(/\s+/g, " "))}</a></span> <span class=meta>${first.date.slice(0, 4)}${guests[first.post] ? ` · guest post by ${esc(guests[first.post])}` : ""} · ${ms.length}</span><ul hidden>${items}</ul></div>`;
    })
    .join("\n");
}

const shell = (title: string, main: string) => `<!doctype html>
<html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel=stylesheet href=wiki.css>
<script>try{const t=localStorage.getItem('acoup-wiki:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
</head><body><nav class=bar><a href=index.html>acoup wiki</a><span class=spacer></span></nav><main>${main}</main>
<script>document.addEventListener('click',e=>{const v=e.target.closest('.voir');if(!v||e.target.closest('a'))return;const o=v.getAttribute('aria-expanded')!=='true';v.setAttribute('aria-expanded',o);v.firstChild.textContent=o?'▾ ':'▸ ';v.parentElement.querySelector('ul').hidden=!o});document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('voir'))e.target.click()})</script>
</body></html>
`;

await rm(new URL("site/", root), { recursive: true, force: true });
await mkdir(new URL("site/", root), { recursive: true });
await copyFile(new URL("src/wiki.css", root), new URL("site/wiki.css", root));

const index = new Map<string, string[]>();
for (const c of concepts) {
  let page: string;
  try {
    page = await read(`pages/${c.slug}.md`);
  } catch {
    problems.push(`${c.slug}: no page yet`);
    continue;
  }
  const mentionList: Mention[] = JSON.parse(await read(`mentions/${c.slug}.json`));
  const mentions = new Map(mentionList.map((m) => [m.n, m]));
  const [, summary = "", body = page] = page.match(/^---\nsummary: (.*)\n---\n([\s\S]*)$/) ?? [];
  const posts = new Set(mentionList.map((m) => m.post)).size;
  if (!index.has(c.group)) index.set(c.group, []);
  index.get(c.group)!.push(`<li><a href="${c.slug}.html">${esc(c.title)}</a><span class=meta>${posts} posts</span><p>${esc(summary)}</p></li>`);
  await writeFile(
    new URL(`site/${c.slug}.html`, root),
    shell(
      c.title,
      `<h1>${esc(c.title)}</h1><p class=summary>${esc(summary)}</p><article>${render(body, c.slug, mentions)}</article>
<section class=mentions><h2>Every mention</h2><p class=meta>${mentionList.length} sentences in ${posts} posts, oldest first. Each number opens the post at that sentence.</p>${allMentions(mentionList)}</section>`,
    ),
  );
}

const posts: Post[] = await Promise.all(
  (await readdir(new URL("posts/", root))).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await read(`posts/${f}`))),
);
const series = Map.groupBy(
  posts.filter((p) => /,? Part [IVXL\d]+/i.test(p.title)).sort((a, b) => a.date.localeCompare(b.date)),
  (p) => p.title.replace(/^(Collections|Fireside|New Acquisitions|Miscellanea|Referenda):\s*/i, "").split(/,? Part [IVXL\d]+/i)[0].replace(/\s+/g, " ").trim(),
);
const seriesHtml = [...series]
  .filter(([, ps]) => ps.length > 1)
  .sort((a, b) => a[1][0].date.localeCompare(b[1][0].date))
  .map(([name, ps]) => `<div class=post><span class=voir role=button tabindex=0 aria-expanded=false>▸ ${esc(name)}</span> <span class=meta>${ps[0].date.slice(0, 4)} · ${ps.length} parts</span><ul hidden>${ps.map((p) => `<li><a href="${esc(p.link)}">${esc(p.title.replace(/\s+/g, " "))}</a></li>`).join("")}</ul></div>`)
  .join("\n");

await writeFile(
  new URL("site/index.html", root),
  shell(
    "acoup wiki",
    `<h1>acoup wiki</h1><p class=summary>Bret Devereaux’s recurring ideas on <a href="https://acoup.blog">acoup.blog</a>, gathered across ${posts.length} posts. Every claim links to the sentence it comes from.</p>
${[...index].map(([g, items]) => `<h2>${esc(g)}</h2><ul class=pages>${items.join("")}</ul>`).join("")}<h2>Series</h2>${seriesHtml}`,
  ),
);

console.log(`${[...index.values()].flat().length} pages, ${series.size} series`);
for (const p of problems) console.log("  " + p);
