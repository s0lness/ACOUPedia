import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { guests, type Post, type Concept, type Mention } from "./corpus";
import { mentionsIn } from "./match";

const root = new URL("../", import.meta.url);
const concepts: Concept[] = JSON.parse(await readFile(new URL("data/concepts.json", root), "utf8"));
const posts: Post[] = await Promise.all(
  (await readdir(new URL("posts/", root)))
    .filter((f) => f.endsWith(".json"))
    .map(async (f) => JSON.parse(await readFile(new URL(`posts/${f}`, root), "utf8"))),
);
posts.sort((a, b) => a.date.localeCompare(b.date));

await mkdir(new URL("mentions/", root), { recursive: true });

for (const concept of concepts) {
  const mentions: Mention[] = [];
  const brief: string[] = [];
  for (const post of posts) {
    const found = mentionsIn(concept, post, mentions.length), hits = found.map((m) => `{{${m.n}}} ${m.sentence}`);
    mentions.push(...found);
    if (hits.length) brief.push(`### ${post.title.replace(/\s+/g, " ")} (${post.date})${guests[post.id] ? ` [guest post by ${guests[post.id]}, not Devereaux]` : ""}\n${hits.join("\n")}`);
  }
  await writeFile(new URL(`mentions/${concept.slug}.json`, root), JSON.stringify(mentions, null, 1));
  await writeFile(new URL(`mentions/${concept.slug}.txt`, root), `# ${concept.title}\n\n${brief.join("\n\n")}\n`);
  const words = brief.join(" ").split(/\s+/).length;
  console.log(`${concept.slug}\t${new Set(mentions.map((m) => m.post)).size} posts\t${mentions.length} mentions\t${words} words`);
}
