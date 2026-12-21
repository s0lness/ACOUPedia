import { sentenceAround, jumpLink } from "./corpus";

const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–" };
const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
const plain = (html: string) => decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

type Raw = { id: number; date: string; link: string; title: { rendered: string }; content: { rendered: string } };
const only = Number(process.argv[2]), file = new URL("../data/drinks.json", import.meta.url), fields = "_fields=id,date,link,title,content";
const posts: Raw[] = only ? [await (await fetch(`https://acoup.blog/wp-json/wp/v2/posts/${only}?${fields}`)).json()] : [];
for (let page = 1; !only; page++) {
  const res = await fetch(`https://acoup.blog/wp-json/wp/v2/posts?per_page=100&page=${page}&${fields}`);
  if (!res.ok) break;
  const batch: Raw[] = await res.json();
  if (!batch.length) break;
  posts.push(...batch);
}

const drink = /\((?:[^()]{0,25}\bdrink!|[^()]{0,25}\bkeep drinking\b[^()]{0,20})\)?/gi;
const out = [];
for (const p of posts.sort((a, b) => a.date.localeCompare(b.date))) {
  const html = p.content.rendered;
  const notes = [...html.matchAll(/class='easy-footnote'><a [^>]*title='([\s\S]*?)'><sup>/g)].map((m) => plain(decode(m[1])));
  const body = (html.replace(/<span class='easy-footnote'>[\s\S]*?<\/span><\/span>|<span class='easy-footnote'>[\s\S]*?<\/span>/g, "").match(/<(p|li|h[1-6]|figcaption)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? []).map(plain);
  for (const para of [...body, ...notes]) {
    for (const m of para.matchAll(drink)) {
      if (/Mahanian/.test(m[0]) || /mark every Clausewitz reference with $/.test(para.slice(0, m.index))) continue;
      let sentence = sentenceAround(para, m.index!, m[0].length);
      const end = para.indexOf(sentence) + sentence.length;
      if (sentence.endsWith(m[0]) && end < para.length - 1) sentence += " " + sentenceAround(para, end + 1, 1);
      out.push({ post: p.id, title: decode(p.title.rendered), date: p.date.slice(0, 10), link: p.link, sentence, jump: jumpLink(p.link, sentence) });
    }
  }
}
if (only) out.splice(0, out.length, ...(JSON.parse(await Bun.file(file).text()) as typeof out).filter((d) => d.post !== only), ...out.filter((d) => d.post === only));
await Bun.write(file, JSON.stringify(out, null, 1));
console.log(`${out.length} drinks in ${new Set(out.map((d) => d.post)).size} posts`);
