# Album

Un site pour rassembler les photos d'un voyage en famille : chacun dépose les siennes, tout le monde les trie et raconte ses souvenirs. Une IA composera ensuite un album à feuilleter et à imprimer (pas encore fait).

## Lancer le site sur son ordinateur

Il faut Node.js 22.18 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

La base et les photos de développement restent dans `.wrangler/`, sur ton ordinateur.

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Lance le site en local |
| `npm run check` | Tests du serveur, tests du navigateur et types |
| `npm run deploy` | Publie le site ([guide](docs/deploiement.md)) |
| `npm run reset-password -- adresse [--remote]` | Donne un nouveau mot de passe à quelqu'un |

## Où se trouve quoi

- `worker/` : l'API (Hono), sur Cloudflare. Base D1 pour les données, R2 pour les images.
- `src/` : le site (React). `upload/` prépare et envoie les photos, `timeline/` affiche et réordonne, `sort/` gère le tri rapide, `viewer/` la photo en grand.
- `shared/` : ce que les deux partagent (types, ordre des photos, codes d'invitation).
- `migrations/` : la structure de la base.
- `docs/superpowers/` : [la conception](docs/superpowers/specs/2026-12-23-album-design.md) et [les plans](docs/superpowers/plans/).

## À savoir avant de modifier

- **Les dates sont des heures locales.** `taken_at` et `sort_at` contiennent l'heure affichée par l'appareil au moment de la photo, écrite comme si elle était en UTC. Il faut toujours les afficher avec `timeZone: 'UTC'`.
- **Pas de vote n'est pas un vote neutre.** Sans ligne dans `votes`, la personne n'a pas encore vu la photo.
- **Un non-membre reçoit toujours 404**, jamais 403 : il ne doit pas apprendre qu'un album existe.
- **Toute adresse d'image passe par `photoUrl()`** (`src/data.ts`).
- **L'offre gratuite compte chaque ligne lue dans la base.** Une requête qui parcourt l'album pour chaque membre coûte vite cher.
