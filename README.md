# Album

Un site pour rassembler les photos d'un voyage en famille : chacun dépose les siennes, tout le monde les trie et raconte ses souvenirs. Projet personnel, utilisé pour un voyage en Afrique du Sud.

![Les photos du voyage, jour par jour](docs/captures/chronologie.jpg)

*Les captures de cette page utilisent des images dessinées et des prénoms inventés, pas les photos de la famille.*

## Ce qu'on peut faire

- **Créer un album** et inviter les autres par un lien, ou par un code et un mot de passe.
- **Envoyer des centaines de photos** depuis un téléphone ou un ordinateur. Elles sont réduites dans le navigateur avant l'envoi, HEIC compris.
- **Voir le voyage jour par jour** et corriger une date ou l'ordre à la main.
- **Trier vite**, une photo à la fois, d'un geste : j'aime, neutre, je n'aime pas.
- **Raconter** : un souvenir sur une photo ou sur une journée.
- **Retrouver** les préférées du groupe, ses propres photos, celles qui ont un souvenir.
- **Retirer les doublons**, et récupérer une photo supprimée pendant 30 jours.
- **Ranger les photos sans date** (passées par une messagerie, par exemple) : une IA compare les scènes aux photos datées et ne place que celles dont elle est sûre. Ce rangement s'annule en une fois.

La suite prévue, **pas encore faite** : composer un album à feuilleter et à imprimer.

| Tri rapide | Sur téléphone | Accueil |
|---|---|---|
| <img src="docs/captures/tri.jpg" alt="Tri d'une photo avec trois boutons" width="230"> | <img src="docs/captures/mobile.jpg" alt="La chronologie sur un écran de téléphone" width="230"> | <img src="docs/captures/accueil.jpg" alt="Page d'accueil en forme d'affiche de Noël" width="360"> |

![Une photo ouverte, avec les avis et les souvenirs](docs/captures/photo.jpg)

## Comment c'est fait

| Partie | Outils |
|---|---|
| Site | React 19, TypeScript, Vite, TanStack Query, Motion |
| API | Hono sur Cloudflare Workers, validation avec Zod |
| Données | Cloudflare D1 (base SQL) et R2 (images) |
| IA | Workers AI, modèle `embeddinggemma-2` |
| Tests | Vitest, côté serveur et côté navigateur |

Quelques choix techniques :

- **Tient dans l'offre gratuite de Cloudflare** : les lignes lues dans la base ont été mesurées à 2 000 photos, et les requêtes réécrites en conséquence.
- **Images préparées dans un Web Worker**, pour que l'envoi continue sans figer la page.
- **Doublons et rangement par l'IA réglés sur de vraies photos** : les seuils préfèrent laisser une photo plutôt que de se tromper.
- **Accès** : mots de passe hachés avec PBKDF2, essais limités, et un non-membre reçoit « introuvable » pour un album qui n'est pas le sien. L'adresse d'une image, tirée au hasard, s'ouvre en revanche sans connexion pour qui la possède.

## Lancer le site sur son ordinateur

Il faut Node.js 22.18 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

La base et les photos de développement restent dans `.wrangler/`, sur ton ordinateur. Le rangement par l'IA est la seule fonction qui passe par un compte Cloudflare (`npx wrangler login`).

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Lance le site en local |
| `npm run check` | Tests du serveur, tests du navigateur et types |
| `npm run deploy` | Publie le site ([guide](docs/deploiement.md)) |
| `npm run reset-password -- adresse [--remote]` | Donne un nouveau mot de passe à quelqu'un |

## Où se trouve quoi

- `worker/` : l'API.
- `src/` : le site. `upload/` prépare et envoie les photos, `timeline/` affiche et réordonne, `sort/` gère le tri rapide, `viewer/` la photo en grand.
- `shared/` : ce que les deux partagent (types, ordre des photos, codes d'invitation).
- `migrations/` : la structure de la base.
- `docs/superpowers/` : [la conception](docs/superpowers/specs/2026-12-23-album-design.md) et [les plans](docs/superpowers/plans/).

## À savoir avant de modifier

- **Les dates sont des heures locales.** `taken_at` et `sort_at` contiennent l'heure affichée par l'appareil au moment de la photo, écrite comme si elle était en UTC. Il faut toujours les afficher avec `timeZone: 'UTC'`.
- **Pas de vote n'est pas un vote neutre.** Sans ligne dans `votes`, la personne n'a pas encore vu la photo.
- **Un non-membre reçoit toujours 404**, jamais 403 : il ne doit pas apprendre qu'un album existe.
- **Toute adresse d'image passe par `photoUrl()`** (`src/data.ts`).
- **L'offre gratuite compte chaque ligne lue dans la base.** Une requête qui parcourt l'album pour chaque membre coûte vite cher.
