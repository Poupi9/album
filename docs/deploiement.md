# Mettre l'album en ligne

Le site a sa propre adresse, `album.geoffreyprevot.com`, à côté de `portfolio.geoffreyprevot.com` qui n'est pas touché. Toutes les commandes se lancent depuis le dossier `album`.

**Déjà fait le 23 décembre 2026 :** R2 activé, base et stockage créés, site publié. Il reste l'étape 4 (le code d'inscription), puis les vérifications de l'étape 5. Les étapes 1 à 3 ne servent que pour repartir de zéro ou changer d'ordinateur.

## Avant de commencer

1. **Active R2**, le stockage des photos : dans [Cloudflare](https://dash.cloudflare.com), **Storage & databases > R2 > Overview**, puis va au bout de la souscription. Cloudflare demande un moyen de paiement même pour l'offre gratuite. Tu n'es facturé que si tu dépasses les quantités gratuites (voir plus bas).
2. **Installe Node.js 22.18 ou plus récent**, si ce n'est pas déjà fait, puis lance `npm install`.

## 1. Relier ton ordinateur à Cloudflare

```bash
npx wrangler login
```

Une page s'ouvre dans ton navigateur : accepte.

## 2. Créer la base de données et le stockage

```bash
npx wrangler d1 create album --location weur
```

Si la commande propose de modifier la configuration à ta place, réponds non. Elle affiche un `database_id` : copie-le dans `wrangler.jsonc`, à la place de celui qui s'y trouve.

```bash
npx wrangler r2 bucket create album-photos --location weur
```

Là aussi, réponds non si elle propose de modifier la configuration.

## 3. Mettre en ligne

```bash
npm run deploy
```

La commande construit le site, prépare la base, puis publie. C'est aussi la commande à relancer après chaque modification. Cloudflare crée lui-même l'adresse et le certificat ; la première fois, ça peut demander quelques minutes.

## 4. Qui peut s'inscrire

Tout le monde peut créer un compte, sans code. Un compte neuf ne voit aucun album : pour entrer dans un album, il faut toujours son code d'invitation et son mot de passe. Les créations de compte sont limitées à dix par quart d'heure et par connexion internet.

## 5. À vérifier au premier essai

Ces points n'ont pas pu être testés sans un vrai téléphone ni le vrai site :

- Crée ton compte, puis déconnecte-toi et reconnecte-toi. Si la connexion échoue de temps en temps, regarde **Workers & Pages > album > Metrics** : le plan gratuit limite chaque demande à 10 ms de calcul, et c'est la vérification du mot de passe qui s'en approche le plus. Le remède est le plan payant (5 $ par mois), qui lève cette limite.
- Depuis un iPhone, envoie quelques photos prises avec l'appareil. Leur heure doit être la bonne. Pour garder le lieu, touche « Options » dans la fenêtre de choix et laisse la position activée.
- Choisis une deuxième fois les mêmes photos : le site doit répondre qu'elles étaient déjà là. Si l'iPhone les convertit différemment à chaque envoi, il pourrait créer des doublons.
- Depuis un Android, fais la même chose.
- Trie quelques photos au doigt : la carte doit suivre sans saccade.

## 6. Plus tard : servir les photos sans passer par le site

Au départ, les photos passent par le site (`/img/…`), et chaque image compte dans les 100 000 demandes gratuites par jour. C'est largement suffisant pour commencer. Pour les servir directement :

1. Dans Cloudflare : **R2 > album-photos > Settings > Custom Domains > Add**, puis `photos.geoffreyprevot.com`.
2. Dans `wrangler.jsonc`, remplace `"IMAGE_BASE_URL": "/img"` par `"IMAGE_BASE_URL": "https://photos.geoffreyprevot.com"`.
3. Relance `npm run deploy`.

Dans les deux cas, une image s'ouvre sans connexion pour qui possède son adresse exacte. Cette adresse est tirée au hasard et impossible à deviner, mais quelqu'un du groupe peut la transmettre.

## Ce que ça coûte

Tant que tu restes sous ces quantités, rien. Chiffres relevés dans la documentation de Cloudflare le 23 décembre 2026.

| | Gratuit | Ce que ça représente |
|---|---|---|
| Photos stockées (R2) | 10 Go | Environ 7 000 photos, en comptant 1,4 Mo par photo (estimation) |
| Demandes au site | 100 000 par jour | Une page de l'album en demande une dizaine, plus une par photo affichée pour la première fois |
| Lignes lues dans la base (D1) | 5 millions par jour | Environ 80 visites complètes par jour avec un seul album de 2 000 photos triées par quatre personnes (mesuré : 62 000 lignes par visite). Chaque autre album de cette taille ajoute 28 000 lignes par passage sur la page d'accueil |
| Lignes écrites dans la base (D1) | 100 000 par jour | Bien plus qu'une journée de tri à cinq |

L'IA qui range les photos sans date (Workers AI) a son propre quota gratuit de 10 000 « neurones » par jour. Lire un album de 691 photos en demande une trentaine (mesuré), et chaque photo n'est lue qu'une fois.

Deux choses à savoir :

- **R2 facture ce qui dépasse 10 Go**, à 0,015 $ par Go et par mois (0,0185 $ à partir de 2027). Un album de 2 000 photos en plus coûterait environ 5 centimes par mois.
- **La base et le site ne facturent pas : ils s'arrêtent.** Si la limite du jour est atteinte, le site affiche des erreurs jusqu'à minuit UTC (1 h du matin en hiver, 2 h en été). Rien n'est perdu. Si ça se produit souvent, le plan payant (5 $ par mois) lève cette limite.

## Dépannage

### Quelqu'un a oublié son mot de passe

```bash
npm run reset-password -- papa@exemple.fr --remote
```

La commande affiche un nouveau mot de passe à lui transmettre et déconnecte ses appareils. Sans `--remote`, elle agit seulement sur la base de ton ordinateur.

### Un album a été supprimé par erreur

Il reste récupérable pendant 30 jours. Trouve d'abord son identifiant :

```bash
npx wrangler d1 execute DB --remote --command "SELECT id, title, deleted_at FROM albums WHERE deleted_at IS NOT NULL"
```

Puis remets-le en place, avec son identifiant à la place de `IDENTIFIANT` :

```bash
npx wrangler d1 execute DB --remote --command "UPDATE albums SET deleted_at = NULL WHERE id = 'IDENTIFIANT'"
```

### Garder une copie de la base

```bash
npx wrangler d1 export album --remote --output sauvegarde.sql
```

Ce fichier contient les comptes, les votes et les souvenirs, pas les photos. Garde-le pour toi.

Cloudflare permet aussi de ramener la base à un moment des 7 derniers jours. Tout ce qui a été fait depuis est alors perdu :

```bash
npx wrangler d1 time-travel restore album --timestamp 2026-12-24T18:00:00Z
```

Le site ne garde que des copies réduites (2 500 px) : chacun doit conserver ses photos d'origine.

### Voir les erreurs du site

```bash
npx wrangler tail
```
