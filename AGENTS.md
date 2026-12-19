# acoup-wiki

A wiki of the recurring ideas of Bret Devereaux's blog (acoup.blog), built from its posts. Live at https://acoup.sylve.org. Every page quotes his sentences and links to the post; his text remains his.

## Run

- `bun src/fetch.ts`: downloads every post from the blog's WordPress API into `posts/<id>.json` (title, date, link, paragraphs). Not committed.
- `bun src/mentions.ts`: for each subject of `concepts.json`, finds every sentence that matches and writes `mentions/<slug>.json` (used by the build, committed) and `mentions/<slug>.txt` (numbered `{{n}}`, the input for writing a page, not committed).
- `bun src/build.ts`: renders `site/` (static HTML, about 7,500 pages, under 20 s). Prints every unknown citation `{{n}}` or link `[[slug]]`.
- New post: `bun src/fetch.ts --new` downloads only the posts not yet in `posts/`; once `extract/<id>.json` is written, `bun src/new-post.ts add <id>` checks it (every quote word for word), records the post and appends its sentences to `mentions/*.json` without renumbering; `bun src/new-post.ts pages` lists the pages that appeared or disappeared since the last commit; `bun src/drinks.ts <id>` refreshes the drinks of one post. `routines/acoupedia-new-post.md` is the brief of the daily headless pass that does all of it and publishes (its guard, `routines/acoupedia-new-post/avant.ts`, prints the posts to add, or nothing).
- Deploy: `site/` is committed; pushing `main` publishes it (Cloudflare Pages, no build step, output `site/`).

## Data

- `concepts.json`: one line per written article: slug, title, theme (`group`), and `match`, a regular expression, case-sensitive as soon as it holds a capital. Optional `only` (the paragraph must match) and `skip` (drop the sentence) narrow a pattern that is too wide, without renumbering.
- `pages/<slug>.md`: the article, written to `writing.md`. `{{n}}` cites mention n, `[[slug]]` links another article, `## Main posts` becomes the "Major occurrences" line.
- `extract/<id>.json`: per post, the names, terms and works it mentions, each with a quote checked word for word. Correction maps, replayed at each build: `names-map.json` (category, merges, removals, name and description), `terms-map.json`, `creators.json`, `media.json`, `facets.json` (world and domain).
- `glosses.json`: page address → one-line definition, overriding the one drawn from the extraction (review pass of 18/12/2026 over all short entries: 911 corrected). Fix a short definition here. The build warns when an address no longer exists.
- `wikipedia.json`: page address → Wikipedia article title, written by `bun src/wikipedia.ts` (about 95 requests to the MediaWiki API, run it after a build when entries change). A page with no line here gets no Wikipedia link. `wikipedia-skip.json` lists the addresses whose match is a different subject (onager the animal, Mars the planet); add a wrong match there and rerun. `wikipedia-fix.json` gives the right article where the title alone finds the wrong one (Fujian the carrier, Brennus of the Senones); it wins over the lookup.
- `extract/work-subjects.json`: work key → one or several subjects (military, politics, society, religion, scholarship), the Subject filter of the bibliography. First pass drawn from the topics each citation was filed under and from title keywords, then corrected by hand (20/12/2026); a new work has no subject until a line is added. Films, games and novels have none.
- `extract/modern-periods.json`: entry slug or work key → period inside the Modern world (early-modern, 19th-century, ww1, interwar, ww2, cold-war, today), assigned by hand. A Modern entry without a line stays plain Modern (institutions and places that span the whole era). Works of the early-modern and 19th-century periods need no line.
- `extract/military-fields.json`: slug → field inside the Military domain (arms, units, tactics, fortification, naval, air, logistics, strategy), assigned by hand. A military entry without a line stays plain Military (general histories, narrative sources, culture).
- `extract/authors.json`: every author of a cited work gets a page (`src/authors.ts` splits co-authors). `same` maps a spelling to the name used for the page; `role` overrides the group, which otherwise follows the medium of the works (ancient source, film, game, novel, else historian). A bare surname gets no page unless `same` gives it a full name.
- `extract/works-fix.json`: work key → `year`, `medium`, `period` or `title`, where the citations give the wrong one (a translation year on the Iliad, a play filed as a novel). `null` removes a year. A work merged into another needs the fix on both keys.
- `extract/ancient-periods.json`: slug → period of a Greek or Roman entry (`hellenistic`, `roman-empire`...), where the one drawn from the posts is wrong.
- `extract/redirects.json`: old address → closest surviving page, for a page that disappeared without a merge. Written into `_redirects`; the build warns when the target is missing.
- `extract/works-merge.json`: work key → key of the same work under another title; the citations are added to the target.
- `extract/domains.json`: slug → domain for wars and events and for institutions, assigned by hand (terms take theirs from `facets.json`, works from `work-subjects.json`).
- `extract/ancient-regions.json`: slug → region inside the Other ancient world (Carthage, Egypt, Near East, Persia, Iron Age Europe, steppe, Asia, Americas and Africa), assigned by hand.
- `concepts.json`: an article is a Topic unless a name record gives it a kind; `kind` (with `role`, `world`, `period`) states it directly when the article is about a person, a people or a place.
- `extract/medieval-periods.json`: slug → early, high or late Middle Ages, assigned by hand; an entry that spans them has no line.
- `aliases.json`: absorbed title → article slug or target title. The absorbed page disappears, its address redirects, its name shows as "Also:" on the target. A key with no page of its own just adds another name.
- `series.json`: a one-line summary per series. `images.json`: a photo per entry, loaded from the blog's image host and credited. `drinks.json`: every "(drink!)" of the Clausewitz drinking game (`bun src/drinks.ts`).

## Engine

One object: the page. `src/entities.ts` merges articles, names, terms, works, posts and series into one table of entities, each with a flat address (`/socii`, `/cicero`). Same template everywhere: title, definition, a line of facts, the article if one is written, otherwise the quotes grouped by post ("In the posts"), then See also and Linked from (minus what See also already shows).

- Merging: same name give or take a final "s" and a leading "the". A term and a name that match make one page; an article absorbs the term or name of the same title.
- Homonyms: the most cited page keeps the bare address, the others get a suffix, and each says "Other pages with this name".
- Addresses: the article keeps its slug; otherwise the slugified title, with a suffix on collision. Reserved device names (`con`, `nul`) are avoided.
- Automatic links (`find` in `entities.ts`, `linkify` in `build.ts`): first occurrence in each section of a name or of a form seen at extraction; link as much as possible, the reader should be able to jump from entry to entry. Descriptions and article leads are linked too. A work also answers to its title before the colon (three words or more), and on its author's page to a recognisable part of its title (`ownWorks`). There, a phrase that is also another entry ("Historian of Rome" against a paper titled "Rome, taxes..."), a title shared by several works, or a lowercase paraphrase links the work only when the clause credits it (author of, editor of, cited for...); a short title is not registered in `find` when another title contains it. An author's description that still links none of their works gets one at build time (`credited`): with a single work, the phrase that credits it becomes the link ("cited for an article on...", "author of The Jewish War"); otherwise a sentence "Cited on the blog for..." is appended. Descriptions therefore need not repeat titles. No link for a one-word lowercase English term, nor for a capitalised word that is part of a longer name ("North Korea").
- See also: cosine over shared posts, with a bonus for the same world, for a target with an article, and for a name present in a quote.
- Browse (`browse.html`): the filter tree of All entries (kind, world, domain) printed whole with counts, each branch a link to the filtered view. There is one classification; the old `list-*` addresses redirect to the matching filter.
- Search: `site/index.json` (one row per page) feeds the field in the bar and All entries. Loaded on demand: hover cards (`site/p/<first letter>.json`), the sentences of "Every mention" (`site/m/<slug>.json`), the posts of a subject for the About filter (`site/a/<first letter>.json`).
- Search tolerates typos: when nothing matches, `rank` in `search.ts` falls back to titles within one or two edits ("cesar", "thucidides").
- Phones (under 40rem): every section (article sections, See also, Linked from, Notes, Every mention) starts collapsed under the lead, except "In the posts", Wikipedia style (`folds.ts`, `hidden=until-found`); no table of contents; links navigate directly, only citation numbers open a card.
- Every entity page ends with `suggest()`: GitHub's editor on `pages/<slug>.md` for an article, a pre-filled issue otherwise.
- `site/404.html`: unknown addresses get a real 404 (without it Cloudflare Pages serves the home page with status 200). It carries `<base href=/>` so a deep wrong path still finds its styles.
- `site/contribute.html` (written in `build.ts`): how to fix a page, report something missing, how the site is built and hosted, licence, contact. Linked from the home page and the Encyclopedia menu.
- Client code: `src/client/*.ts`, bundled by the build into `site/wiki.js` (entry `main.ts`; a module does nothing on a page without its root element). The three list pages share `menus.ts` (`filterBar`, `options`); `posts.ts`, `bibliography.ts` and `browse.ts` hold what differs. The page behaviours are one module each: `nav.ts` (drawer), `theme.ts`, `disclosure.ts` (the `.voir` toggle, which also opens the entry named by a `#hash`), `toc.ts`, `read.ts` (read marks), `preview.ts` (hover cards), `folds.ts` (phone sections). `src/labels.ts` holds the labels shared by the build and the client.
- Navigation: two groups, The blog (Start here, Posts, Timeline, Bibliography) and Encyclopedia (All entries, Browse). Under 64rem the links live in a drawer that slides from the left, with the dark mode switch, and search opens from a magnifier into a full-page overlay closed by a back arrow.
- Colours: dark mode is the blog's own palette (slate `#413e4a`, mauve links `#e8c3df`); light mode is a paper tinted with the same mauve. Monospace chrome, serif reading text.
- Kind colours: one hue per kind of entry (`--k-person`, `--k-place`, `--k-event`, `--k-term`, `--k-work`, `--k-fiction`, `--k-topic`), shown as a small icon (CSS mask, drawn in `wiki.css`) before the kind label in the facts line, search results and All entries. The map from kind to hue is `hue`, in `labels.ts`.
- World icons: the world in the facts line (Roman arch, Greek temple, pyramid for other ancient, tower for medieval, factory for modern) uses the same CSS-mask technique, with a colour per world (`--w-<world>`).
- Link previews: `blurb()` in `build.ts` and `src/card.png`, a 512 px render of `favicon.svg` without rounded corners, to redo when the favicon changes.

## Pitfalls

- Citation numbers `{{n}}` follow the order of posts and sentences. `mentions/*.json` is committed to pin them: running `mentions.ts` on a different set of posts renumbers, and existing pages then cite the wrong sentence. Run it only to add a subject, and commit only the new subject's file.
- The corpus of record is 405 posts. The first five (May 2019) were added after the others: their mentions carry the highest numbers in `mentions/*.json` and are sorted back by date at build time. The API embeds footnote numbers that change over time, so a fresh `fetch` never reproduces `site/` byte for byte. Do not commit `site/` from a fresh download.
- Guest posts are listed in `guests` of `src/corpus.ts`. A sentence that cites one must name its author. A new guest post is one more line there.
- A pattern that is too wide fills "Every mention" with unrelated sentences: narrow it with `only` or `skip`.
- `wiki.css` and `wiki.js` are cached for hours: their address carries a fingerprint computed by the build.
- Jump links to a sentence are text fragments: Chrome, Edge and Safari only.
- The build warns "no Main posts" for `clausewitz-drinking-game`: no post treats it at length.
- Bret Devereaux's name links to his Bluesky wherever it appears (`linkBret`); the blog is named in full, never "acoup.blog", in the pages.

- Type scale: the `--t-*` variables at the top of `src/wiki.css` are the only font declarations. Serif for reading: `--t-display` (home title only), `--t-title` (h1), `--t-section` (h2), `--t-group` (a heading inside a list or under a section), `--t-item` (title of a list item, body size in bold), `--t-lead` (definition, article text), `--t-body` (quotes, links, list lines), `--t-small` (a description under a title). Monospace for chrome: `--t-nav`, `--t-ui` (meta lines, controls, counts), `--t-micro` (uppercase labels, citation numbers). One bold weight, 600. Phones redefine the variables, never a size on a selector. A new element takes one of them, never its own size.
- Spacing scale: `--s-1` to `--s-7` (0.25 to 4rem) for every margin, gap and padding between blocks; `--gutter`, `--bar`, `--control`, `--indent` and `--radius` for the frame and the controls. The timeline keeps its own geometry.
- One component, one rule: popovers (`.navm, .ddm, .results, .preview`), bordered rows (`.pages, .plist, .quotes`), buttons (`.out a, .more`), numbered sentences (`.notes li, .mentions .post li`) and descriptions under a title are each styled once, by a grouped selector.
