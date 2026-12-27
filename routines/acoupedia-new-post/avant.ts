import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const run = (...cmd: string[]) => Bun.spawnSync(cmd, { cwd: root, stdout: "pipe", stderr: "pipe" });

const unpushed = run("git", "rev-list", "origin/main..HEAD");
if (unpushed.exitCode !== 0 || unpushed.stdout.toString().trim()) {
  console.error("commits of acoup-wiki are not pushed: git push origin main");
  process.exit(3);
}
const fetched = run(process.execPath, "src/fetch.ts", "--new");
if (fetched.exitCode !== 0) {
  console.error(fetched.stderr.toString());
  process.exit(3);
}
const done = JSON.parse(run("git", "show", "HEAD:extract/posts.json").stdout.toString()) as Record<string, unknown>;
const pending = readdirSync(join(root, "posts"))
  .filter((f) => f.endsWith(".json") && !done[f.slice(0, -5)])
  .map((f) => JSON.parse(readFileSync(join(root, "posts", f), "utf8")))
  .sort((a, b) => a.date.localeCompare(b.date));

if (!pending.length) console.error("no new post on the blog");
else console.log(`Posts to add, oldest first (id | date | title | words):\n${pending.map((p) => `${p.id} | ${p.date} | ${p.title} | ${p.paragraphs.join(" ").split(/\s+/).length}`).join("\n")}`);
