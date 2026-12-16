# Writing a page of the acoup wiki

The wiki explains Bret Devereaux's recurring ideas on acoup.blog to a reader who has not read every post. Each page gathers what he says about one subject across all his posts.

## Your input

For each slug you are given, read `mentions/<slug>.txt` in full. It lists, post by post in date order, every paragraph that matches the subject. Each matching sentence carries a number `{{n}}`. Some matches are off topic (a word used in another sense): ignore them.

## Your output

Write `pages/<slug>.md`:

```
---
summary: One sentence, under 30 words, saying what the subject is in his terms.
---

Body.
```

Body rules:

- 500 to 900 words. Plain, precise English, in the present tense for his arguments ("Devereaux argues...").
- Open with one or two paragraphs: what the subject is and why it matters to him.
- Then `##` sections in whatever order fits the subject. Usually: where he lays it out (the defining posts), how it comes back in later posts (what he uses it for), and how his view evolves or what he argues against.
- Every factual claim or argument carries at least one citation `{{n}}` right after it, n taken from the input. Cite the sentence that supports the claim. Several are fine: `{{12}}{{40}}`.
- Only what is in the input. No outside knowledge, no dates or figures he does not give, no judgment of whether he is right.
- Quote him sparingly: at most three short quotes per page, each under 25 words, as `> quote {{n}}` blockquotes or inline “quotes” followed by `{{n}}`.
- Link other wiki pages with `[[slug]]`, only these slugs: fremen-mirage, sparta, western-way-of-war, logistics, subsistence-farming, warrior-aristocracy, citizen-soldiers, socii, marian-reforms, state-capacity, modern-system, steppe-nomads, dothraki, siege-of-gondor, strategy-games, grain, iron, textiles, polybius, clausewitz. Link where the connection is in his text.
- End with `## Series and key posts`: a bullet list of the three to eight posts a reader should open first, each as `- {{n}} one line on what that post does`, n being a mention from that post.
- Formatting available: paragraphs, `##`, `*italic*`, `[[slug]]`, `{{n}}`, `>` blockquotes, `- ` bullets. Nothing else. No em dashes.

Check before you finish: every `{{n}}` exists in the input and the sentence it points to supports the claim.
