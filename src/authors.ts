import type { Work } from "./reference";

export type Authors = { same: Record<string, string>; role: Record<string, string> };
export type Cited = { name: string; role: string; page: boolean; works: Work[] };

const tidy = (s: string) => s.replace(/\((?:eds?|trans|translators?|editors?|series editor|attributed)[^)]*\)/gi, "").replace(/,? et al\.?/i, "").replace(/\s+/g, " ").trim();

export const namesOf = (by: string | null, a: Authors): string[] => {
  const whole = tidy(by ?? "");
  if (!whole) return [];
  const mapped = a.same[whole] ?? whole;
  const parts = a.role[mapped] ? [mapped] : mapped.split(/\s*(?:,|;| and | & | with |^with )\s*/).map((p) => p.replace(/^with /, "").trim()).filter(Boolean);
  return [...new Set(parts.map((p) => a.same[p] ?? p))];
};

const defaultRole = (works: Work[]) => {
  const m = new Set(works.map((w) => w.medium));
  if (m.has("ancient")) return "ancient";
  if (m.has("film") || m.has("tv")) return "artist";
  if (m.has("game")) return "studio";
  if (m.has("fiction") || m.has("play") || m.has("poem")) return "writer";
  return [...m].every((x) => ["blog", "podcast", "video", "website", "art", "speech"].includes(x)) ? "writer" : "historian";
};

export const citedAuthors = (works: Work[], a: Authors): Cited[] => {
  const by = new Map<string, Work[]>();
  for (const w of works) for (const n of namesOf(w.by, a)) (by.get(n) ?? by.set(n, []).get(n)!).push(w);
  return [...by].map(([name, ws]) => {
    const role = a.role[name] ?? defaultRole(ws);
    return { name, role, works: ws, page: role !== "-" && (name.includes(" ") || !!a.role[name] || role === "ancient" || role === "studio") };
  });
};
