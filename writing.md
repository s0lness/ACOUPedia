# Writing a page of the acoup wiki

The wiki covers what Bret Devereaux writes on acoup.blog, one subject per page. A page reads like a sourced Wikipedia entry: neutral, dense, to the point. Every sentence carries information.

## Input

For each slug you are given, read `mentions/<slug>.txt` in full. It lists, post by post in date order, every sentence of the blog that matches the subject, each with a number `{{n}}`. Some matches are off topic (a word used in another sense): ignore them. If the file is too large to read in one go, read it in parts until you have read all of it.

## Output

Write `pages/<slug>.md`:

```
---
summary: One sentence under 25 words.
---

Body.
```

## Style

- Encyclopedic register. Short declarative sentences. No rhetoric, no hedging filler, no "interestingly", no "it is worth noting", no addressing the reader, no conclusion that restates.
- The first sentence defines the subject and bolds its name: "The **Fremen Mirage** is a term coined by Bret Devereaux for ...". For a person, place or work: "**Polybius** is ... In Devereaux's writing he serves as ...".
- Attribute arguments, not facts. Write "Devereaux argues that ..." once for a contested claim, then state the supporting points plainly with citations. Never present his opinion as settled fact, never judge whether he is right.
- Length follows the material: 120 to 250 words for a thin subject, up to 600 for a rich one. Shorter is better when nothing is lost.
- Lead paragraph of two to four sentences, then `##` sections with plain noun titles ("Definition", "Evidence", "Uses in later posts", "Criticism of popular views", "In fiction"). No section for a single sentence.
- Every factual sentence ends with at least one citation `{{n}}` taken from the input, pointing at a sentence that supports it. Up to three per sentence.
- Only what the input says. No outside knowledge, no dates or figures he does not give.
- At most one direct quote, under 20 words, only if the wording itself matters.
- Link other pages with `[[slug]]` where his text makes the connection. Allowed slugs are listed in `data/concepts.json`. Link a subject once, at its first mention.
- End with `## Main posts`: two to six lines, each `- {{n}}` alone, n being a mention from that post. Pick the posts where the subject is treated at length. The site turns each line into the post title.
- Formatting available: paragraphs, `##`, `**bold**` (subject name only), `*italic*` (titles of works), `[[slug]]`, `{{n}}`, `- ` bullets. No em dashes. No blockquotes.

Check before you finish: every `{{n}}` exists in the input and supports its sentence; every `[[slug]]` is in `data/concepts.json`.
