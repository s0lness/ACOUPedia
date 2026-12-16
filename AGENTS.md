# acoup-wiki

Un wiki des idées récurrentes de Bret Devereaux (acoup.blog), à partir des 400 billets. Privé tant que Bret n'a pas donné son accord : chaque page cite ses phrases, son texte reste le sien.

## Lancer

- `bun src/mentions.ts` : pour chaque sujet de `concepts.json`, trouve toutes les phrases qui le citent et écrit `mentions/<slug>.json` (pour le site) et `mentions/<slug>.txt` (pour l'agent rédacteur, phrases numérotées `{{n}}`).
- Rédaction : un agent Opus par lot de sujets suit `writing.md` et écrit `pages/<slug>.md`.
- `bun src/build.ts` : rend `site/` (HTML statique, ouvrir `site/index.html`). Signale toute citation `{{n}}` ou lien `[[slug]]` inconnu.

## Pièces

- `posts/` : copie de `~/projects/acoup-typos/posts` (récupérés par son `src/fetch.ts`), gitignorée.
- `concepts.json` : slug, titre, expression régulière. Sensible à la casse dès qu'elle contient une majuscule.
- Design : sylve-studio (papier crème, chrome monospace, corps en serif de lecture, clair et sombre). Repli sur place : `▸`/`▾` du catalogue de gestes.

## Pièges

- Une expression trop large ramène des phrases hors sujet dans « Every mention » (le rédacteur les ignore, la liste non).
- Les liens de saut sont des text fragments : Chrome, Edge, Safari.
