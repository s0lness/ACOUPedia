const rows: [string, string, string, string][] = JSON.parse(await Bun.file(new URL("../site/index.json", import.meta.url)).text());
const kinds = ["figure", "author", "state", "place", "institution", "event", "myth", "thing", "term"];
const want = rows.filter((r) => kinds.includes(r[2]));
const skip = new Set<string>(await Bun.file(new URL("../data/wikipedia-skip.json", import.meta.url)).json());
const other = /^(Name list|Surname list|Given name|Set index|Index of|List of ships)\b/;
const out: Record<string, string> = {};
for (let i = 0; i < want.length; i += 50) {
  const batch = want.slice(i, i + 50);
  const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=description|pageprops&ppprop=disambiguation&titles=${encodeURIComponent(batch.map((r) => r[1]).join("|"))}`;
  const j = await (await fetch(url, { headers: { "User-Agent": "ACOUPedia/1.0 (https://github.com/s0lness/ACOUPedia)" } })).json();
  const hop = new Map<string, string>();
  for (const k of ["normalized", "redirects"]) for (const x of j.query[k] ?? []) hop.set(x.from, x.to);
  const pages = new Map<string, any>(Object.values<any>(j.query.pages).map((p) => [p.title, p]));
  for (const r of batch) {
    let t = r[1];
    for (let n = 0; n < 4 && hop.has(t); n++) t = hop.get(t)!;
    const p = pages.get(t);
    if (!p || p.missing !== undefined || p.pageprops?.disambiguation !== undefined || skip.has(r[0]) || other.test(p.description ?? "")) continue;
    out[r[0]] = p.title;
  }
  await Bun.sleep(1000);
}
Object.assign(out, await Bun.file(new URL("../data/wikipedia-fix.json", import.meta.url)).json());
await Bun.write(new URL("../data/wikipedia.json", import.meta.url), "{\n" + Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
console.log(`${Object.keys(out).length} of ${want.length} resolved`);
