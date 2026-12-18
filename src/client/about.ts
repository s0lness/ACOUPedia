import { kindLabel, load, norm, score } from "./search";

const box = document.querySelector<HTMLElement>(".aboutbox");
if (box) {
  const input = box.querySelector<HTMLInputElement>("input")!, chip = box.querySelector<HTMLButtonElement>(".tag")!, sug = box.querySelector<HTMLElement>(".asug")!;
  const shards = new Map<string, Promise<Record<string, number[]>>>();
  const url = (slug: string) => {
    const p = new URLSearchParams(location.search);
    if (slug) p.set("about", slug); else p.delete("about");
    history.replaceState(null, "", p.size ? `?${p}${location.hash}` : location.pathname + location.hash);
  };
  const set = async (slug: string, title?: string) => {
    sug.replaceChildren();
    input.value = "";
    if (slug) {
      title ??= (await load()).find((x) => x.row[0] === slug)?.row[1] ?? slug;
      if (!shards.has(slug[0])) shards.set(slug[0], fetch(`a/${slug[0]}.json`).then((r) => r.json()));
      const ids = (await shards.get(slug[0])!)[slug] ?? [];
      chip.textContent = `${title} ×`;
      document.dispatchEvent(new CustomEvent("about", { detail: ids }));
    } else document.dispatchEvent(new CustomEvent("about", { detail: null }));
    chip.hidden = !slug;
    input.hidden = !!slug;
    url(slug);
  };
  input.addEventListener("input", async () => {
    const text = norm(input.value).trim(), ws = text.split(/\s+/).filter(Boolean);
    const rows = ws.length ? (await load()).filter((x) => x.row[2] !== "post" && x.row[2] !== "series").map((x) => [x, score(x, text, ws)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];
    if (norm(input.value).trim() !== text) return;
    sug.replaceChildren(...rows.map(([x]) => {
      const b = document.createElement("button"), kind = document.createElement("span");
      b.type = "button";
      b.textContent = x.row[1];
      kind.className = "meta";
      kind.textContent = ` ${kindLabel[x.row[2]] ?? ""}`;
      b.append(kind);
      b.addEventListener("click", () => set(x.row[0], x.row[1]));
      return b;
    }));
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") sug.querySelector<HTMLElement>("button")?.click(); });
  chip.addEventListener("click", () => set(""));
  document.addEventListener("about-clear", () => { if (!chip.hidden) set(""); });
  const start = new URLSearchParams(location.search).get("about");
  if (start) set(start);
}
