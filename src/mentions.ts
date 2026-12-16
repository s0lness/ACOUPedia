import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { sentenceAround, jumpLink, guests, type Post, type Concept, type Mention } from "./corpus";

const root = new URL("../", import.meta.url);
const concepts: Concept[] = JSON.parse(await readFile(new URL("concepts.json", root), "utf8"));
const posts: Post[] = await Promise.all(
  (await readdir(new URL("posts/", root)))
    .filter((f) => f.endsWith(".json"))
    .map(async (f) => JSON.parse(await readFile(new URL(`posts/${f}`, root), "utf8"))),
);
posts.sort((a, b) => a.date.localeCompare(b.date));

await mkdir(new URL("mentions/", root), { recursive: true });

for (const concept of concepts) {
  const caseSensitive = /[A-Z]/.test(concept.match.replace(/\\[a-zA-Z]/g, ""));
  const pattern = new RegExp(concept.match, caseSensitive ? "g" : "gi");
  const mentions: Mention[] = [];
  const brief: string[] = [];
  for (const post of posts) {
    const hits: string[] = [];
    post.paragraphs.forEach((paragraph, para) => {
      const seen = new Set<string>();
      for (const m of paragraph.matchAll(pattern)) {
        const sentence = sentenceAround(paragraph, m.index!, m[0].length);
        if (seen.has(sentence)) continue;
        seen.add(sentence);
        hits.push(`{{${mentions.length + 1}}} ${sentence}`);
        mentions.push({ n: mentions.length + 1, post: post.id, title: post.title, date: post.date, link: post.link, para, sentence, jump: jumpLink(post.link, sentence) });
      }
    });
    if (hits.length) brief.push(`### ${post.title.replace(/\s+/g, " ")} (${post.date})${guests[post.id] ? ` [guest post by ${guests[post.id]}, not Devereaux]` : ""}\n${hits.join("\n")}`);
  }
  await writeFile(new URL(`mentions/${concept.slug}.json`, root), JSON.stringify(mentions, null, 1));
  await writeFile(new URL(`mentions/${concept.slug}.txt`, root), `# ${concept.title}\n\n${brief.join("\n\n")}\n`);
  const words = brief.join(" ").split(/\s+/).length;
  console.log(`${concept.slug}\t${new Set(mentions.map((m) => m.post)).size} posts\t${mentions.length} mentions\t${words} words`);
}
