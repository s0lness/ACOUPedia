import { fictionLabel, hue, kindLabel, roleLabel } from "../labels";
import { paintRead } from "./read";

export type Row = [slug: string, title: string, kind: string, gloss: string, posts: number, place: string, domain: string, flags: number, forms: string[], sub: string, period: string];
type Indexed = { row: Row; title: string; forms: string[]; gloss: string };

const ARTICLE = 1, ITALIC = 2;
export const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const version = new URL((document.currentScript as HTMLScriptElement).src).searchParams.get("v");
let index: Promise<Indexed[]> | undefined;
export const load = () => (index ??= fetch(`index.json?v=${version}`).then((r) => r.json()).then((rows: Row[]) => rows.map((row) => ({ row, title: norm(row[1]), forms: row[8].map(norm), gloss: norm(row[3]) }))));

const meta = (r: Row) => (r[2] === "post" || r[2] === "series" ? kindLabel[r[2]] : `${r[7] & ARTICLE ? "Overview" : (r[5].startsWith("fiction:") && fictionLabel[r[2]]) || ((r[2] !== "work" && roleLabel[r[9]]) || kindLabel[r[2]])} · ${r[4]} post${r[4] > 1 ? "s" : ""}`);

export type Card = [title: string, text: string, meta: string, date?: string];
const shards = new Map<string, Promise<Record<string, Card>>>();
export const cardOf = (slug: string) => {
  const key = slug[0];
  if (!shards.has(key)) shards.set(key, fetch(`p/${key}.json?v=${version}`).then((r) => (r.ok ? r.json() : {})));
  return shards.get(key)!.then((cards) => cards[slug]);
};

function score(x: Indexed, q: string, ws: string[]): number {
  const starts = (t: string) => ws.every((w) => t.startsWith(w) || t.includes(" " + w) || t.includes("-" + w));
  const has = (t: string) => ws.every((w) => t.includes(w));
  let s = 0;
  if (x.title === q) s = 100;
  else if (x.title.startsWith(q)) s = 80;
  else if (x.forms.includes(q)) s = 70;
  else if (starts(x.title)) s = 60;
  else if (has(x.title)) s = 45;
  else if (x.forms.some(has)) s = 40;
  else if (has(x.gloss)) s = 15;
  else return 0;
  const [, , kind, , posts, , , flags] = x.row;
  return s + (flags & ARTICLE ? 8 : 0) + Math.min(10, Math.log2(1 + posts) * 1.5) - (kind === "post" ? 5 : kind === "work" ? 3 : 0);
}

export const near = (a: string, b: string) => {
  const k = a.length >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > k) return false;
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > k) return false;
    prev = row;
  }
  return prev[b.length] <= k;
};
export function rank(all: Indexed[], q: string, ws: string[]): (readonly [Indexed, number])[] {
  const exact = all.map((x) => [x, score(x, q, ws)] as const).filter(([, s]) => s > 0);
  if (exact.length || !ws.every((w) => w.length >= 4)) return exact.sort((a, b) => b[1] - a[1]);
  return all.filter((x) => ws.every((w) => x.title.split(/[\s-]+/).some((t) => near(w, t)))).map((x) => [x, Math.log2(1 + x.row[4])] as const).sort((a, b) => b[1] - a[1]);
}

export function rowLink(r: Row, cls: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = cls;
  a.href = `${r[0]}.html`;
  const t = document.createElement(r[7] & ITALIC || r[2] === "work" ? "i" : "span");
  t.className = "t";
  t.textContent = r[1];
  const k = document.createElement("span");
  k.className = `meta k k-${r[7] & ARTICLE ? "topic" : (hue[r[2]] ?? "post")}`;
  k.textContent = meta(r);
  const g = document.createElement("span");
  g.className = "g";
  g.textContent = r[3];
  a.append(t, " ", k, g);
  return a;
}

const groups: [string, (kind: string) => boolean, number][] = [
  ["Pages", (k) => k !== "post" && k !== "series" && k !== "work", 7],
  ["Posts and series", (k) => k === "post" || k === "series", 4],
  ["Works", (k) => k === "work", 3],
];

for (const form of document.querySelectorAll<HTMLFormElement>("form.search")) {
  const input = form.querySelector("input")!, panel = form.querySelector<HTMLElement>(".results")!;
  let active = -1;
  const links = () => [...panel.querySelectorAll<HTMLAnchorElement>("a.r")];
  const select = (i: number) => {
    const l = links();
    active = l.length ? (i + l.length) % l.length : -1;
    l.forEach((a, j) => a.setAttribute("aria-selected", String(j === active)));
    l[active]?.scrollIntoView({ block: "nearest" });
  };
  const close = () => { panel.hidden = true; };
  const render = async () => {
    const value = input.value, q = norm(value).trim(), ws = q.split(/\s+/).filter(Boolean);
    if (!ws.length) return close();
    const all = await load();
    if (input.value !== value) return;
    const hits = rank(all, q, ws);
    panel.replaceChildren();
    const parts = groups.map(([label, test, max]) => [label, hits.filter(([x]) => test(x.row[2])).slice(0, max)] as const).filter(([, part]) => part.length);
    for (const [label, part] of parts.sort((a, b) => b[1][0][1] - a[1][0][1])) {
      const h = document.createElement("h2");
      h.textContent = label;
      panel.append(h, ...part.map(([x]) => rowLink(x.row, "r")));
    }
    const foot = document.createElement(hits.length ? "a" : "p");
    foot.className = "foot";
    const entries = hits.filter(([x]) => x.row[2] !== "post" && x.row[2] !== "series").length;
    foot.textContent = hits.length ? (entries === 1 ? "1 entry ›" : `All ${entries.toLocaleString("en")} entries ›`) : "Nothing matches.";
    if (foot instanceof HTMLAnchorElement) foot.href = `all.html?q=${encodeURIComponent(value)}`;
    panel.append(foot);
    panel.hidden = false;
    select(0);
    paintRead(panel);
  };
  input.addEventListener("input", render);
  input.addEventListener("focus", () => { load(); if (input.value) render(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { close(); input.blur(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!panel.hidden) select(active + (e.key === "ArrowDown" ? 1 : -1)); }
    else if (e.key === "Enter" && !panel.hidden && links()[active]) { e.preventDefault(); location.href = links()[active].href; }
  });
  document.addEventListener("click", (e) => { if (!form.contains(e.target as Node)) close(); });
}
document.addEventListener("keydown", (e) => {
  const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]");
  const combo = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
  if (!combo && (e.key !== "/" || typing || e.ctrlKey || e.metaKey || e.altKey)) return;
  const input = [...document.querySelectorAll<HTMLInputElement>("form.search input")].find((i) => i.offsetParent);
  if (!input) return;
  e.preventDefault();
  input.focus();
  input.select();
});
