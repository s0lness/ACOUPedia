# ACOUPedia

**A wiki of the ideas, people, places, terms and books that come up on Bret Devereaux's history blog, [A Collection of Unmitigated Pedantry](https://acoup.blog/).**

Live at https://acoup.sylve.org. It is an unofficial fan project, not affiliated with or endorsed by Bret Devereaux. Every page quotes his posts and links back to them; his text remains his.

## What is in it

- About 120 overviews, long written pages on recurring subjects (the Fremen Mirage, the socii, Sparta, logistics).
- About 7,000 short entries, one per person, place, event, term and work the blog mentions, each with the sentences where it appears.
- A page per post and per series, a bibliography, a timeline, a browsable classification, and a search over everything.

## How it is organized

```mermaid
flowchart TD
  blog["The blog"] --> post["Post"]
  post -->|"part of"| series["Series"]
  post -->|"mentions"| entry["Entry<br>a one-line gloss and every sentence that mentions it"]
  post -->|"cites"| work["Work<br>book, source, film, game"]
  work --> bib["Bibliography"]
  work -. "is also an" .-> entry
  entry -->|"about 120 have a long written page"| overview["Overview"]
  entry --> type["Type<br>person, people or state, place,<br>war or event, term, work, topic"]
  entry --> place["Place<br>Roman world, Europe, Asia,<br>fictional worlds"]
  entry --> period["Period<br>antiquity, Middle Ages, modern"]
  entry --> subject["Subject<br>military, politics, economy,<br>religion, scholarship"]
```

Every entry has one type. Place, period and subject are each optional: a general concept has no place, a fictional character no period. An overview is not a type: Sparta is a state and Hannibal a person, each with an overview. A topic is an overview on a subject that is none of the other types (logistics, armor).

## The classification

Entries and posts are filed along the same four axes. A post has its own types and one more axis, About, for the film, game or novel it examines.

```mermaid
flowchart TD
  entry(["Entry"])
  post(["Post or series"])
  entry --> type
  entry --> place
  entry --> period
  entry --> subject
  post --> place
  post --> period
  post --> subject
  post --> ptype
  post --> about

  type["<b>Type</b><br>People<br>Authors, artists and scholars<br>Peoples and states<br>Places<br>Institutions<br>Wars and events<br>Gods, myths and fictional characters<br>Weapons, vehicles and ships<br>Terms<br>Works<br>Topics"]
  place["<b>Place</b><br>Greek world<br>Roman world<br>Europe<br>Middle East and North Africa<br>Asia and the steppe<br>Americas<br>Africa<br>Fictional worlds"]
  period["<b>Period</b><br>Prehistory<br>Antiquity<br>Middle Ages<br>Modern"]
  subject["<b>Subject</b><br>Military<br>Political and legal<br>Economic and social<br>Religious<br>Scholarly"]
  ptype["<b>Type of post</b><br>Essay<br>Series<br>Fireside<br>Short post<br>Guest post"]
  about["<b>About</b><br>Film and TV<br>Games<br>Novels"]
```

Most values divide once more:

| Axis | Value | Divides into |
|---|---|---|
| Type | People | rulers and statesmen, commanders and soldiers, religious figures, inventors and engineers, private persons |
| | Authors, artists and scholars | ancient and medieval authors, historians, strategists, philosophers and scientists, writers, filmmakers and artists, publishers and studios |
| | Peoples and states | states and empires, peoples and tribes, dynasties and houses |
| | Wars and events | wars and campaigns, battles and sieges |
| | Works | book, article, ancient or medieval source, film, TV series, game, novel and other media |
| Place | Europe | Britain and Ireland, France and the Low Countries, Germany and Central Europe, Italy, Spain and Portugal, Scandinavia, Russia and Eastern Europe |
| | Middle East and North Africa | Mesopotamia and the Levant, Egypt and Nubia, Persia and Iran, Carthage and North Africa, Arabia and the caliphates, Anatolia and the Ottomans |
| | Asia and the steppe | steppe and Central Asia, China, Japan and Korea, India, Southeast Asia |
| | Americas | United States and Canada, Indigenous Americas, Latin America |
| | Fictional worlds | Middle-earth, Westeros, Dune, Star Wars and others |
| Period | Antiquity | Archaic and classical Greece, Hellenistic world, Roman Republic, Roman Empire, late antiquity |
| | Middle Ages | early, high, late |
| | Modern | early modern, long nineteenth century, First World War, interwar, Second World War, Cold War, since 1991 |
| Subject | Military | arms and armour, units and command, wars and battles, tactics and battle, fortification and siege, naval and air warfare, logistics and recruitment, strategy and doctrine |
| | Political and legal | regimes and ideas, offices and assemblies, law and courts, diplomacy, administration and public finance, citizenship |
| | Economic and social | trade, money and markets, classes, farming, textiles, values and culture, metals and mining, family and household, population and health |
| | Religious | ritual and priesthood, gods and myths, Christianity, Judaism and Islam |
| | Scholarly | method and theory, academia, language and literature, sources and reference works, games and popular history |

- An entry has one type and usually one subject, two when it sits in two fields (the dilectus is military and political).
- A post or series takes up to two places, periods and subjects, decided by reading it in full: what it is about, not what it cites.
- Anything set only in a fictional world has no period.

The site is static HTML generated by one script. There is no framework and no dependency beyond [Bun](https://bun.sh).

## Run it

```sh
bun src/fetch.ts    # downloads the posts from the blog's public API into posts/ (not committed)
bun src/build.ts    # renders site/
```

Open `site/index.html`, or serve `site/` with any static server.

## Layout

```
concepts.json     the written articles: slug, title, theme, pattern that finds their mentions
pages/            one Markdown file per written article
writing.md        how an article is written
mentions/         every sentence of the blog matching each article (pins the citation numbers)
extract/          per post, the people, places, terms and works it mentions, plus correction maps
glosses.json      corrected one-line definitions
aliases.json      merged entries and alternate names
series.json       one-line summary per series
images.json       photos shown on entries
drinks.json       the Clausewitz drinking game tally
src/
  fetch.ts        downloads the posts
  mentions.ts     builds mentions/
  entities.ts     merges everything into one table of pages
  build.ts        renders site/
  client/         search, filters, hover cards (bundled into site/wiki.js)
  wiki.css
site/             the generated site, as deployed
```

## Change something

| To | Edit |
|---|---|
| Fix or extend a written article | `pages/<slug>.md`, following `writing.md` |
| Add an article on a new subject | a line in `concepts.json`, then `bun src/mentions.ts` and a new `pages/<slug>.md` |
| Fix the one-line definition of a short entry | `glosses.json` |
| Merge two entries, or add another name for one | `aliases.json` |
| Fix a category, a definition or a wrong merge in the short entries | the correction maps in `extract/` (`names-map.json`, `terms-map.json`) |
| Add a photo to an entry | `images.json` |
| Change the look or the engine | `src/` |

Pull requests are welcome. Leave `site/` out of them: it is rebuilt on merge, and a fresh download of the posts changes thousands of generated files. `AGENTS.md` describes how the engine works and what to watch for.

Every page of the site ends with a link that opens its article in GitHub's editor, or a pre-filled issue for the short entries.

## Licence

The code is under the MIT licence (`LICENSE`). The written articles in `pages/` are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), like Wikipedia's text. Sentences quoted from the blog remain Bret Devereaux's.
