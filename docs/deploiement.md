# Mettre l'album en ligne

Compte une demi-heure la première fois. Remplace partout `exemple.fr` par ton domaine.

Toutes les commandes se lancent depuis le dossier `album`.

## Avant de commencer

1. **Vérifie que ton domaine est bien géré par Cloudflare.** Ouvre [dash.cloudflare.com](https://dash.cloudflare.com) : ton domaine doit apparaître dans la liste avec le statut « Active ». S'il n'y est pas, ajoute-le avec « Add a domain » et suis les instructions (il faudra changer les serveurs de noms chez le vendeur du domaine).
2. **Active R2**, le stockage des photos : dans le menu, **Storage & databases > R2 > Overview**, puis va au bout de la souscription. Cloudflare passe par une page de paiement même pour l'offre gratuite. Tu n'es facturé que si tu dépasses les quantités gratuites (voir plus bas).
3. **Installe Node.js 22.18 ou plus récent**, si ce n'est pas déjà fait.

## 1. Relier ton ordinateur à Cloudflare

```bash
npm install
```

```bash
npx wrangler login
```

Une page s'ouvre dans ton navigateur : accepte.

## 2. Créer la base de données et le stockage

```bash
npx wrangler d1 create album --location weur
```

Si la commande propose de modifier la configuration à ta place, réponds non. Elle affiche un `database_id` : copie-le dans `wrangler.jsonc`, à la place de `00000000-0000-0000-0000-000000000000`.

```bash
npx wrangler r2 bucket create album-photos --location weur
```

Là aussi, réponds non si elle propose de modifier la configuration.

## 3. Choisir l'adresse du site

Dans `wrangler.jsonc`, ajoute cette ligne sous `"name": "album",` :

```jsonc
"routes": [{ "pattern": "album.exemple.fr", "custom_domain": true }],
```

Cloudflare crée lui-même l'enregistrement DNS et le certificat. Le sous-domaine ne doit pas déjà exister sous forme de CNAME.

## 4. Mettre en ligne

```bash
npm run deploy
```

La commande construit le site, prépare la base, puis publie. C'est aussi la commande à relancer après chaque modification.

Ouvre `https://album.exemple.fr`. Au premier passage, le certificat peut demander quelques minutes.

## 5. À vérifier au premier essai

Ces points n'ont pas pu être testés sans un vrai téléphone ni le vrai site :

- Crée ton compte, puis déconnecte-toi et reconnecte-toi. Si la connexion échoue de temps en temps, regarde **Workers & Pages > album > Metrics** : le plan gratuit limite chaque demande à 10 ms de calcul, et c'est la vérification du mot de passe qui s'en approche le plus.
- Depuis un iPhone, envoie quelques photos prises avec l'appareil. Leur heure doit être la bonne. Pour garder le lieu, touche « Options » dans la fenêtre de choix et laisse la position activée.
- Depuis un Android, fais la même chose.
- Trie quelques photos au doigt : la carte doit suivre sans saccade.

## 6. Plus tard : servir les photos sans passer par le site

Au départ, les photos passent par le site (`/img/…`), et chaque image compte dans les 100 000 demandes gratuites par jour. C'est largement suffisant pour commencer. Pour les servir directement :

1. Dans Cloudflare : **R2 > album-photos > Settings > Custom Domains > Add**, puis `photos.exemple.fr`.
2. Dans `wrangler.jsonc`, remplace `"IMAGE_BASE_URL": "/img"` par `"IMAGE_BASE_URL": "https://photos.exemple.fr"`.
3. Relance `npm run deploy`.

Dans les deux cas, une image s'ouvre sans connexion pour qui possède son adresse exacte. Cette adresse est tirée au hasard et impossible à deviner, mais quelqu'un du groupe peut la transmettre.

## Ce que ça coûte

Tant que tu restes sous ces quantités, rien. Chiffres relevés dans la documentation de Cloudflare le 23 décembre 2026.

| | Gratuit | Ce que ça représente |
|---|---|---|
| Photos stockées (R2) | 10 Go | Environ 7 000 photos, en comptant 1,4 Mo par photo (estimation) |
| Demandes au site | 100 000 par jour | Une page de l'album en demande une dizaine, plus une par photo affichée pour la première fois |
| Lignes lues dans la base (D1) | 5 millions par jour | Environ 80 visites complètes d'un album de 2 000 photos que quatre personnes ont triées (mesuré : 62 000 lignes par visite) |
| Lignes écrites dans la base (D1) | 100 000 par jour | Bien plus qu'une journée de tri à cinq |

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

Il reste récupérable pendant 30 jours. Remplace le titre :

```bash
npx wrangler d1 execute DB --remote --command "UPDATE albums SET deleted_at = NULL WHERE title = 'Dolomites'"
```

### Garder une copie de la base

```bash
npx wrangler d1 export album --remote --output sauvegarde.sql
```

Ce fichier contient les comptes, les votes et les souvenirs, pas les photos. Garde-le pour toi. Cloudflare permet aussi de revenir en arrière de 7 jours avec `npx wrangler d1 time-travel restore`.

Le site ne garde que des copies réduites (2 500 px) : chacun doit conserver ses photos d'origine.

### Voir les erreurs du site

```bash
npx wrangler tail
```
