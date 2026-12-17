# acoup-wiki

Un wiki des idées récurrentes de Bret Devereaux (acoup.blog), à partir des 400 billets. En ligne et public sur https://acoup.sylve.org (Access retiré le 17/12/2026 à la demande de Sylve) : chaque page cite les phrases de Bret, son texte reste le sien.

## Lancer

- `bun src/mentions.ts` : pour chaque sujet de `concepts.json`, trouve toutes les phrases qui le citent et écrit `mentions/<slug>.json` (pour le site) et `mentions/<slug>.txt` (pour l'agent rédacteur, phrases numérotées `{{n}}`).
- Rédaction : un agent Opus par lot de sujets suit `writing.md` et écrit `pages/<slug>.md`.
- `bun src/build.ts` : rend `site/` (HTML statique, ouvrir `site/index.html`). Signale toute citation `{{n}}` ou lien `[[slug]]` inconnu.
- Déployer : commiter `site/` et pousser sur main. Projet Pages `acoup-wiki` (sans build, sortie `site/`).

## Pièces

- `posts/` : copie de `~/projects/acoup-typos/posts` (récupérés par son `src/fetch.ts`), gitignorée.
- `series.json` : une ligne de résumé par série (affichée sous le titre, filtre Series de l’Article list) ; le build signale une série sans résumé.
- `drinks.json` : les « (drink!) » de Clausewitz (`bun src/drinks.ts`, depuis l’API WordPress, notes comprises), section « Drinking game » de la page Clausewitz.
- `concepts.json` : slug, titre, expression régulière. Sensible à la casse dès qu'elle contient une majuscule.
- Accueil : la liste `sections` de `src/build.ts` (ordre des rubriques). Chaque `group` de `concepts.json` doit y figurer (le build le signale). Page `articles.html` (les ~400 billets du blog : chronologique par année, A–Z sans préfixe, par rubrique du sujet le plus cité ; chaque billet montre ses 4 sujets principaux ; filtre par type `.filt` : Essays, Series, Fireside, Short, Guest, voir `typeOf` ; Series montre les séries en unités repliées avec leur résumé, `.serblock` ; `articles.html#slug` ouvre la série, `/series` redirige via `site/_redirects`), triées par `sorter()` : boutons exclusifs, et Chronological bascule récent/ancien (flèche) quand on reclique.
- Article : la section `## Main posts` du `.md` devient la phrase « Treated at length in… » sous le résumé (une série y est listée en entier, chaque partie en lien). Une série regroupe les « Part N » et les billets dont le titre commence par son nom (Interlude, Retrospective). « See also » (5 sujets aux billets les plus partagés, cosinus, hors liens du texte) et « Linked from » (pages dont le texte fait `[[slug]]`).
- `timeline.html` : sous 70rem ou sur écran tactile (paysage compris), frise verticale (`.vt`, une ligne par mois, nom de série à son premier épisode de l’année) à la place de la frise horizontale. Sur bureau, une ligne par année, un point par billet (essai, billet court, épisode de série ; survol = carte du billet depuis `posts.json` : titre, date, début), les séries sur des couloirs avec leur nom (clic vers `articles.html#slug`, qui déplie la série).
- Notes : en fin d’article, chaque citation du texte, renumérotée 1, 2, 3… dans l’ordre d’apparition (texte et Notes ; « Every mention » garde les numéros de `mentions/`), phrase avec le sujet en gras souligné, et le billet en lien.
- Barre : non fixe ; « ACOUPedia » à gauche sur bureau seulement ; sur mobile, quatre onglets égaux (« Articles »), page courante soulignée, bouton thème au bout. « Every mention » : clic sur un titre = dépli ; ↗ en fin de ligne vers le billet, et après chaque phrase vers le billet à cette phrase.
- Sommaire (`.toc`, articles à 3 sections ou plus) : fixe dans la marge gauche dès 78rem avec la section en cours, repliable au-dessus du texte sinon.
- Recherche sur Article list (`.psearch`) : filtre les titres au fil de la frappe, combinée au filtre de type.
- Recherche sur l’accueil : sujets (`previews.json`) et billets (`posts.json`, le lien en 5e champ), sans serveur.
- Bret Devereaux : chaque mention dans le texte (`linkBret`) pointe vers son Bluesky ; le blog se nomme « A Collection of Unmitigated Pedantry » (`blog`), jamais « acoup.blog ».
- Pages du wiki lues : ouvrir un article le note (`acoup-wiki:read-pages`), coche dans Contents, gris dans See also et la recherche.
- Billets lus : un clic sur un lien de billet (`a[data-id]`) le note dans `localStorage` (`acoup-wiki:read`) ; coche dans « Article list », point estompé sur la frise.
- `start.html` : ordre de lecture, liste `startHere` de `src/build.ts` (le build signale une série ou une page inconnue).
- Liens externes (acoup.blog) : nouvel onglet partout (`external()` dans `shell`).
- Aperçus au survol (script de `shell`) ; au toucher, premier tap = carte (avec « Open ›»), second tap = action normale : lien vers un article (`previews.json`, écrit par le build) et exposant de citation (phrase et billet, clic = saut à la note `#nK`, surlignée ; le numéro de la note ramène à l’exposant d’où l’on vient, `#cK-j` ; la carte reste au survol, avec « Read in context ›»).
- Design : sylve-studio (papier crème, chrome monospace, corps en serif de lecture, clair et sombre). Repli sur place : `▸`/`▾` du catalogue de gestes.

## Pièges

- Billets invités (Michael Taylor et d'autres) : listés dans `guests` de `src/corpus.ts`, signalés au rédacteur et dans « Every mention ». Une phrase qui les cite doit nommer l'auteur invité. Un nouveau billet invité = une ligne là.
- Les numéros `{{n}}` dépendent de l'ordre des billets et des phrases : relancer `mentions.ts` après un nouveau fetch renumérote, et les pages existantes pointent alors à côté.
- Une expression trop large ramène des phrases hors sujet dans « Every mention » (le rédacteur les ignore, la liste non).
- `wiki.css` est servie avec un cache de 4 h : son URL porte une empreinte (`?v=`, calculée par le build), sinon un HTML neuf s’affiche avec une CSS périmée.
- Les liens de saut sont des text fragments : Chrome, Edge, Safari.
- Index (onglet « Index ») : `bibliography.html`, `names.html`, `glossary.html`, construites par `src/reference.ts` depuis `extract/<id>.json` (une extraction par billet, notes comprises, chaque citation vérifiée mot pour mot) et `extract/posts.json`. Corrections par agents, rejouables : `extract/names-map.json` (catégorie parmi figure, state, place, institution, event, myth, fiction avec son œuvre, cat, other ; fusions ; suppressions), `extract/terms-map.json` (garder si étranger, technique ou forgé et réemployé ; fusions), `extract/creators.json` (réalisateur, créateur ou studio des films, séries et jeux), `extract/media.json` (article, blog, podcast, video, website, other pour les anciens « article » et « other » ; les blogs, podcasts, vidéos et sites de même titre sont fusionnés). Tri « By type » dans Bibliography. Chats : Academicats compte pour Ollie et Percy, le chat sans nom de juin 2021 pour Percy (photo). Menu gauche dès 78rem, aussi dans l’Article list (catégories de la page active ; la phrase de la page en tête). Deux axes combinables par page, dans la marge (rangées sous la recherche sur mobile) : Bibliography Type × Period + filtre Recommended ; Names Category × World ; Glossary Domain × World + filtre Coined. `extract/facets.json` (`n|clé` → world, `t|clé` → world et domain). La liste est groupée par l’axe 1, ou par l’axe 2 quand l’axe 1 est choisi, avec un sommaire de groupes en tête ; le premier état est rendu au build. Les compteurs suivent l’autre axe et la recherche. « By topic » reste un bouton de l’Article list. `names-map` accepte aussi `name` et `desc`. Un nom qui est aussi un terme du glossaire prend la définition et les citations du terme, onglets et rangée de filtres en dessous. Recherche commune : `site/refsearch.json` donne « Also in … » vers `page?q=`. Une entrée a son adresse (`#n-…`, `#w-…`, `#g-…`). Citations dans `site/<page>.json`, chargées à la première interaction ; un dépli montre toutes les citations, des plus récentes aux plus anciennes, groupées par billet ; dans la Bibliography, celles qui fondent le tag « recommended » portent l’étiquette « recommends ».
