export type Post = { id: number; date: string; link: string; title: string; paragraphs: string[]; notes?: string[] };
export type Concept = { slug: string; title: string; group: string; match: string; only?: string; skip?: string; kind?: string; role?: string; world?: string; period?: string };
export type Mention = { n: number; post: number; title: string; date: string; link: string; para: number; sentence: string; jump: string };

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
const fragment = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D");

export function sentenceAround(paragraph: string, at: number, length: number): string {
  let index = 0;
  for (const segment of [...segmenter.segment(paragraph)].flatMap((s) => s.segment.split(/(?<=[.?!][’”)]?\d{1,3} )(?=[A-Z‘“])/))) {
    if (at >= index && at + length <= index + segment.length) return segment.trim();
    index += segment.length;
  }
  return paragraph;
}

export function jumpLink(link: string, sentence: string): string {
  const words = sentence.split(" ");
  if (words.length <= 8) return `${link}#:~:text=${fragment(sentence)}`;
  return `${link}#:~:text=${fragment(words.slice(0, 4).join(" "))},${fragment(words.slice(-4).join(" "))}`;
}

export const guests: Record<number, string> = {
  7418: "Robin S. Reich",
  9163: "Michael Taylor",
  16352: "James Baillie",
  18080: "Michael Taylor",
  18966: "Michael Taylor",
  20787: "Michael Taylor",
  38311: "Michael Taylor",
};

export const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const greek: Record<string, string> = { α: "a", β: "b", γ: "g", δ: "d", ε: "e", ζ: "z", η: "e", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "ph", χ: "ch", ψ: "ps", ω: "o" };
const dashed = (t: string) => t.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const slugify = (t: string) => dashed(norm(t).replace(/þ/g, "th")) || dashed(norm(t).replace(/[α-ω]/g, (c) => greek[c] ?? c));
