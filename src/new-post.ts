import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import type { Concept, Mention, Post } from "./corpus";
import { mentionsIn } from "./match";
import { loadReference } from "./reference";

const root = new URL("../", import.meta.url);
const json = async <T>(path: string): Promise<T> => JSON.parse(await readFile(new URL(path, root), "utf8"));
const save = (path: string, data: unknown, indent?: number) => writeFile(new URL(path, root), JSON.stringify(data, null, indent));
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

const periods = ["roman-republic", "roman-empire", "greece", "hellenistic", "late-antiquity", "near-east", "prehistory", "medieval", "early-modern", "19th-century", "world-wars", "contemporary", "transhistorical", "fiction"];
const fields: Record<string, Record<string, (v: unknown) => boolean>> = {
  works: {
    kind: (v) => ["book", "ancient", "article", "game", "film", "fiction", "tv", "document", "other"].includes(v as string),
    title: (v) => typeof v === "string" && v.length > 0,
    author: (v) => v === null || typeof v === "string",
    year: (v) => v === null || Number.isInteger(v),
    period: (v) => periods.includes(v as string),
    topics: (v) => Array.isArray(v),
    stance: (v) => ["uses", "mentions", "recommends", "critiques"].includes(v as string),
    ref: (v) => v === null || typeof v === "string",
  },
  names: {
    type: (v) => ["person", "war", "battle", "character", "institution", "people", "place", "fictional-people", "other", "pet"].includes(v as string),
    name: (v) => typeof v === "string" && v.length > 0,
    desc: (v) => typeof v === "string" && v.length > 0,
    period: (v) => periods.includes(v as string),
    work: (v) => v === null || typeof v === "string",
    depth: (v) => ["discussed", "mentioned"].includes(v as string),
  },
  terms: {
    term: (v) => typeof v === "string" && v.length > 0,
    lang: (v) => typeof v === "string" && v.length > 0,
    gloss: (v) => typeof v === "string" && v.length > 0,
    coined: (v) => typeof v === "boolean",
  },
};

async function add(id: number) {
  const post = await json<Post>(`posts/${id}.json`);
  if (!existsSync(new URL(`extract/${id}.json`, root))) throw new Error(`extract/${id}.json is missing`);
  const extract = await json<Record<string, Record<string, unknown>[]> & { post: number }>(`extract/${id}.json`);
  const text = flat([...post.paragraphs, ...(post.notes ?? [])].join(" ")), slugs = new Set((await json<Concept[]>("data/concepts.json")).map((c) => c.slug)), errors: string[] = [];
  if (extract.post !== id) errors.push(`"post" must be ${id}`);
  for (const [section, checks] of Object.entries(fields)) {
    if (!Array.isArray(extract[section])) { errors.push(`"${section}" must be a list`); continue; }
    extract[section].forEach((row, i) => {
      const label = `${section}[${i}] ${row.title ?? row.name ?? row.term ?? ""}`;
      for (const [key, ok] of Object.entries(checks)) if (!ok(row[key])) errors.push(`${label}: bad "${key}": ${JSON.stringify(row[key])}`);
      if (typeof row.quote !== "string" || !text.includes(flat(row.quote))) errors.push(`${label}: the quote is not in the post word for word`);
      for (const t of (row.topics as string[] | undefined) ?? []) if (!slugs.has(t)) errors.push(`${label}: topic "${t}" is not an article slug of data/concepts.json`);
    });
  }
  if (errors.length) { console.log(errors.join("\n")); process.exit(1); }

  const posts = await json<Record<string, [string, string, string]>>("extract/posts.json");
  posts[id] = [post.title, post.date, post.link];
  await save("extract/posts.json", posts);

  const touched: string[] = [];
  for (const concept of await json<Concept[]>("data/concepts.json")) {
    const path = `mentions/${concept.slug}.json`, mentions = await json<Mention[]>(path);
    if (mentions.some((m) => m.post === id)) continue;
    const found = mentionsIn(concept, post, Math.max(0, ...mentions.map((m) => m.n)));
    if (!found.length) continue;
    await save(path, [...mentions, ...found], 1);
    touched.push(`${concept.slug} (${found.length}: {{${found[0].n}}} to {{${found.at(-1)!.n}}})`);
  }

  const ref = await loadReference(new URL("extract/", root));
  const fresh = <T extends { hits: { post: number }[] }>(list: T[]) => list.filter((e) => e.hits.every((h) => h.post === id));
  const facets = await json<Record<string, unknown>>("extract/facets.json"), subjects = await json<Record<string, unknown>>("extract/work-subjects.json");
  console.log(`Post ${id} added: ${extract.works.length} works, ${extract.names.length} names, ${extract.terms.length} terms.`);
  console.log(`\nArticles with new sentences (mentions appended):\n${touched.map((t) => `  ${t}`).join("\n") || "  none"}`);
  console.log(`\nNew names (key, category, name):\n${fresh(ref.names).map((n) => `  n|${n.key}\t${n.cat}\t${n.name}${facets["n|" + n.key] ? "" : "\tno facets line"}`).join("\n") || "  none"}`);
  console.log(`\nNew terms (key, kind, term):\n${fresh(ref.terms).map((t) => `  t|${t.key}\t${t.kind}\t${t.term}${facets["t|" + t.key] ? "" : "\tno facets line"}`).join("\n") || "  none"}`);
  console.log(`\nNew works (key, medium, title, by):\n${fresh(ref.works).map((w) => `  ${w.key}\t${w.medium}\t${w.title}\t${w.by ?? "no author"}${subjects[w.key] ? "" : "\tno subject"}`).join("\n") || "  none"}`);
}

async function pages() {
  type Row = [slug: string, title: string, kind: string, gloss: string];
  const before = Bun.spawnSync(["git", "show", "HEAD:site/index.json"], { cwd: new URL(".", root).pathname.replace(/^\/(\w:)/, "$1") });
  const old = new Set((JSON.parse(before.stdout.toString()) as Row[]).map((r) => r[0]));
  const now = await json<Row[]>("site/index.json"), gone = [...old].filter((s) => !now.some((r) => r[0] === s));
  for (const [slug, title, kind, gloss] of now) if (!old.has(slug)) console.log(`+ ${kind}\t${slug}\t${title}\t${gloss}`);
  for (const slug of gone) console.log(`- ${slug}`);
}

const [command, id] = process.argv.slice(2);
if (command === "add" && Number(id)) await add(Number(id));
else if (command === "pages") await pages();
else { console.log("usage: bun src/new-post.ts add <post id> | pages"); process.exit(1); }
