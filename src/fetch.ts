import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const onlyNew = process.argv.includes("--new"), dir = process.argv.slice(2).find((a) => !a.startsWith("--"));
const out = dir ? pathToFileURL(`${dir}/`) : new URL("../posts/", import.meta.url);
type Raw = { id: number; date: string; link: string; title: { rendered: string }; content: { rendered: string } };

const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–" };
const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
const paragraphs = (html: string) => (html.match(/<(p|li|h[1-6]|figcaption)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [])
  .map((b) => decode(b.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim())
  .filter(Boolean);

await mkdir(out, { recursive: true });
let count = 0;
for (let page = 1; ; page++) {
  const res = await fetch(`https://acoup.blog/wp-json/wp/v2/posts?per_page=${onlyNew ? 10 : 100}&page=${page}&_fields=id,date,link,title,content`);
  if (page > 1 && res.status === 400) break;
  if (!res.ok) throw new Error(`acoup.blog answered ${res.status}`);
  const batch: Raw[] = await res.json();
  if (!batch.length) break;
  for (const p of batch) {
    if (onlyNew && existsSync(new URL(`${p.id}.json`, out))) continue;
    const post = { id: p.id, date: p.date.slice(0, 10), link: p.link, title: decode(p.title.rendered), paragraphs: paragraphs(p.content.rendered) };
    await writeFile(new URL(`${p.id}.json`, out), JSON.stringify(post, null, 1));
    count++;
  }
  if (onlyNew) break;
}
console.log(`${count} posts`);
