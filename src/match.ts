import { sentenceAround, jumpLink, type Concept, type Mention, type Post } from "./corpus";

export function mentionsIn(concept: Concept, post: Post, from: number): Mention[] {
  const caseSensitive = /[A-Z]/.test(concept.match.replace(/\\[a-zA-Z]/g, ""));
  const pattern = new RegExp(concept.match, caseSensitive ? "g" : "gi"), found: Mention[] = [];
  post.paragraphs.forEach((paragraph, para) => {
    const seen = new Set<string>();
    for (const m of paragraph.matchAll(pattern)) {
      const sentence = sentenceAround(paragraph, m.index!, m[0].length);
      if (seen.has(sentence)) continue;
      seen.add(sentence);
      found.push({ n: from + found.length + 1, post: post.id, title: post.title, date: post.date, link: post.link, para, sentence, jump: jumpLink(post.link, sentence) });
    }
  });
  return found;
}
