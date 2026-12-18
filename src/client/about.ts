import { load } from "./search";

const select = document.querySelector<HTMLSelectElement>("select.about");
if (select) {
  const shards = new Map<string, Promise<Record<string, number[]>>>();
  const set = async (slug: string) => {
    const p = new URLSearchParams(location.search);
    if (slug) p.set("about", slug); else p.delete("about");
    history.replaceState(null, "", p.size ? `?${p}${location.hash}` : location.pathname + location.hash);
    if (!slug) return document.dispatchEvent(new CustomEvent("about", { detail: null }));
    if (!shards.has(slug[0])) shards.set(slug[0], fetch(`a/${slug[0]}.json`).then((r) => r.json()));
    document.dispatchEvent(new CustomEvent("about", { detail: (await shards.get(slug[0])!)[slug] ?? [] }));
  };
  select.addEventListener("change", () => set(select.value));
  document.addEventListener("about-clear", () => { if (select.value) { select.value = ""; set(""); } });
  const start = new URLSearchParams(location.search).get("about");
  if (start) (async () => {
    if (![...select.options].some((o) => o.value === start)) select.add(new Option((await load()).find((x) => x.row[0] === start)?.row[1] ?? start, start), 1);
    select.value = start;
    set(start);
  })();
}
