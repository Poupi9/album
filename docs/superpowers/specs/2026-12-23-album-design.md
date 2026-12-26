# Album — document de conception

Date : 2026-12-23 (révisé après retours du porteur) · Statut : **validé le 2026-12-23** (le porteur a demandé l'exécution) · Langue de l'interface : français

Légende : **[Décidé]** = dit ou validé par le porteur du projet. **[Mon choix]** = proposition de l'assistant, avec sa raison ; à corriger si besoin.

## 1. Intention

Une application web où un petit groupe (4 à 5 personnes) crée ensemble l'album photo d'un voyage. Chacun dépose ses photos, tout le monde voit celles des autres, chacun vote et commente. Une IA compose ensuite un album complet à partir de l'ordre chronologique, des lieux, des votes, des commentaires et du style choisi. Le groupe retouche le résultat, choisit une version finale, la feuillette sur le web et l'exporte en PDF pour la faire imprimer en papeterie.

**Pourquoi :** cadeau de Noël 2026 pour le père du porteur du projet, afin de garder une trace commune des voyages faits ensemble. Le père reçoit une carte annonçant que l'application est en cours de développement ; il n'y a pas d'échéance serrée, l'objectif est de bien faire. Un éventuel produit commercial est hors de vue pour l'instant. Au début, l'application sert uniquement à la famille.

**Premier usage réel :** un voyage à 4 personnes, environ 500 photos par personne (1 500 à 2 000 au total, beaucoup de quasi-doublons).

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Envoi simple de centaines de photos depuis un Mac ou un téléphone.
- Une chronologie commune, corrigeable à la main quand les dates sont fausses.
- Un tri rapide des photos, façon « swipe », pour voter vite.
- Des chapitres construits d'abord sur les lieux (GPS des photos), puis sur les jours et les écarts de temps.
- Votes et commentaires qui pèsent réellement sur l'album généré.
- Un album qui a l'air fait pour ce voyage (thème, style, écriture), pas un modèle générique.
- Un éditeur de pages libre avec des réglages globaux, et un export PDF propre pour impression.

**Non-objectifs (première version)**
- Pas de commande ni de livraison d'impression intégrées. [Décidé]
- Dates perdues (envoi par WhatsApp) : l'IA compare la photo aux photos datées de l'album et la range seulement si la scène est reconnue sans hésitation. Le jour choisi est marqué « à vérifier » et tout le rangement s'annule. Les autres restent en bas, dans « Sans date », et se placent à la main. [Décidé le 26 décembre 2026, remplace la correction manuelle seule]
- Pas de génération d'images par IA : l'IA trie, regroupe, rédige et met en page. [Mon choix]
- Pas de multi-organisation, de facturation ni de pages publiques.
- Pas d'application mobile native ; le site doit rester utilisable sur téléphone pour l'envoi, le tri, le vote et la lecture. [Mon choix]
- Pas d'édition simultanée à plusieurs sur le même brouillon (chacun a sa copie).
- Pas de conservation des photos originales : seules les versions réduites sont stockées. [Mon choix]

**Anti-objectifs (un échec même si tout « marche »)**
- Fuite de vie privée : une photo de famille vue par quelqu'un qui n'est pas membre de l'album. Le niveau de protection retenu pour la v1 est décrit en section 7.
- Une photo perdue ou remplacée sans que personne l'ait voulu.
- Une légende inventée par l'IA présentée comme un souvenir réel : les textes viennent des commentaires du groupe, des dates et des lieux, sinon ils restent neutres. [Mon choix]
- Un album qui ressemble à un modèle impersonnel, ou un album où chaque chapitre n'a qu'une seule photo.

## 3. Contraintes et hypothèses

- **Pile technique : Cloudflare** (choix du porteur). [Décidé] Workers (API et pages), base D1, stockage R2, file de tâches Queues.
- **Domaine :** il appartient au porteur ; reste à confirmer qu'il est géré dans Cloudflare. À l'étape 1, l'assistant donnera au porteur les instructions pas à pas pour le relier à l'application (par exemple un sous-domaine). [Décidé]
- **Coûts, vérifiés sur la documentation Cloudflare le 2026-12-23 :** le plan gratuit des Workers donne 100 000 requêtes par jour et 10 ms de CPU par requête (l'attente réseau ne compte pas) ; Queues est disponible en gratuit (10 000 opérations par jour, messages conservés 24 h) ; R2 offre 10 Go gratuits par mois et la sortie de données est gratuite. Le Worker est de toute façon nécessaire (il porte l'API et accède à la base). Le plan payant (5 $ par mois au minimum) n'est a priori pas requis. Non vérifié : les limites gratuites du navigateur sans interface de Cloudflare, d'où le choix de l'impression par le navigateur pour le PDF (5.12). Sources : developers.cloudflare.com (pages « Workers pricing », « Workers limits », « Queues pricing », « R2 pricing »).
- Les limites de temps des Workers imposent de faire le travail d'IA en arrière-plan via une file, jamais dans une requête utilisateur.
- Les photos sont réduites **dans le navigateur** avant l'envoi : version « album » (grand côté ≈ 2 500 px, JPEG ≈ 300–500 Ko, soit environ 1 Go pour 2 000 photos) et miniature (≈ 512 px). [Mon choix] À 2 500 px, une photo pleine page A4 paysage fait environ 210 ppp : suffisant pour une impression en papeterie.
- La clé de l'API Claude reste dans un secret du Worker, jamais côté navigateur.
- Les coûts d'IA sont à mesurer au premier essai ; prévoir un plafond configurable de photos analysées par album.

## 4. Approches envisagées

| | Approche | Pour | Contre |
|---|---|---|---|
| A | Supabase + Next.js | Le plus rapide : comptes, base, stockage et temps réel fournis | Dépendance à un fournisseur, plan payant vite nécessaire pour le stockage |
| **B** | **Tout sur Cloudflare** | Reste sur le domaine du porteur, stockage R2 très économique, plan gratuit probablement suffisant | Comptes et file d'analyse à construire soi-même |
| C | Serveur personnel | Contrôle total, coût le plus bas | Sauvegardes et sécurité à gérer : trop lourd pour ce projet |

**Retenu : B**, par le porteur. A était recommandé par l'assistant ; B est assumé, avec davantage de travail sur les comptes.

## 5. Fonctionnement

### 5.1 Comptes et albums
- Chaque personne a un compte (e-mail + mot de passe). [Décidé : comptes ; mon choix : e-mail + mot de passe]
- On crée un album (titre, dates, thème). Le créateur obtient un code d'invitation et un mot de passe d'album ; les autres rejoignent avec les deux. [Décidé : mot de passe d'album]
- Rôles : **créateur** (peut désigner la version finale, supprimer l'album) et **membres** (tout le reste). [Mon choix]

### 5.2 Envoi des photos
- Sélection multiple depuis l'ordinateur ou la galerie du téléphone ; envoi en lots avec reprise après échec.
- Avant la réduction (qui efface les métadonnées), le navigateur lit la **date de prise de vue** (EXIF), les **coordonnées GPS** éventuelles, et calcule une **empreinte perceptuelle** (pour repérer les quasi-doublons).
- **Chaîne de repli pour la date :** (1) date EXIF ; (2) date contenue dans un nom de fichier d'appareil photo (par exemple `PXL_20260715_143022`) ; (3) date de modification du fichier. Les cas (2) et (3) sont marqués « date incertaine » (champ `taken_at_source`). Les noms de fichiers WhatsApp (`IMG-20260715-WA0012`) donnent la date d'envoi, pas de prise de vue : date incertaine aussi. Un filtre « dates incertaines » aide à les replacer. [Mon choix]
- **Conseil affiché à l'envoi :** envoyer les photos depuis la galerie ou l'appareil photo plutôt que depuis WhatsApp, qui supprime date et lieu. Sur iPhone, le sélecteur de photos du navigateur peut retirer la localisation tant qu'on n'a pas activé l'option de position dans « Options » : à vérifier au premier essai, et à expliquer à l'écran d'envoi.
- Une même personne qui renvoie la même photo ne crée pas de doublon (empreinte du contenu).

### 5.3 Chronologie partagée
- Toutes les photos de l'album, triées par date. Le groupe peut les regrouper par jour.
- **Correction manuelle :** appui long + glisser pour déplacer une photo ailleurs dans la chronologie. L'ordre corrigé est **commun à tout l'album** ; dernier changement gagnant. [Mon choix]

### 5.4 Votes et commentaires
- Chaque membre peut mettre sur chaque photo : **j'aime** (+1), **je n'aime pas** (−1) ou **neutre** (0, « vue, sans avis »). L'absence de vote veut dire « pas encore vue ». Un seul vote par personne et par photo.
- Commentaires sur une photo (le souvenir qui va dans l'album). **Commentaires de moment :** une note attachée à une journée de la chronologie. [Mon choix : un « moment » = un jour, pour rester simple]

### 5.5 Mode tri rapide (swipe)
Un écran dédié, pensé pour le téléphone, qui fait défiler les photos une par une, dans l'ordre de la chronologie, en commençant par la première que la personne n'a pas encore vue. [Décidé : idée du porteur]
- Glisser vers la droite = j'aime, vers la gauche = je n'aime pas, vers le bas ou bouton « passer » = neutre. Sur Mac : flèches du clavier.
- Un bouton « commentaire » ouvre une zone de texte sur la carte, sans quitter le tri.
- Compteur et barre de progression ; bouton annuler le dernier choix ; on peut quitter et reprendre plus tard ; chaque choix est enregistré tout de suite. [Mon choix]
- Les photos de la personne elle-même sont incluses.

### 5.6 Analyse IA (arrière-plan)
Pour chaque photo, une tâche en file envoie la miniature à un modèle de vision (classe Haiku) et enregistre une fiche : description courte en français, étiquettes, score de qualité (flou, yeux fermés, cadrage), présence de personnes, et éventuellement un lieu ou monument reconnu, à traiter comme un indice et jamais comme un fait. Les quasi-doublons sont regroupés avec l'empreinte perceptuelle plus la proximité de date, sans appel d'IA. [Mon choix]

### 5.7 Lieux
- Les coordonnées GPS lues à l'envoi servent à regrouper les photos en **lieux** (voir règles en 5.9) et à nommer les chapitres.
- Le nom d'un lieu s'obtient par géocodage inverse **une fois par lieu** (centre du regroupement), avec un service gratuit dont on respecte les conditions d'usage. Seules des coordonnées, jamais des photos, lui sont envoyées. [Mon choix]
- Les photos sans coordonnées reprennent le lieu de la photo géolocalisée la plus proche dans le temps (règle en 5.9).
- Une **page « carte du voyage »** (tracé des lieux) est possible plus tard ; elle n'est pas dans la v1.

### 5.8 Questionnaire avant génération
Un tunnel de questions, avec exemples visuels quand c'est possible :
1. Nombre de pages visé (ordre de grandeur 40 à 120) et photos par page en moyenne.
2. Thème (montagne, mer, ville…) et ambiance (épurée, chaleureuse, vintage…), via des aperçus.
3. Famille d'écriture (aperçus avec un vrai texte), dont une calligraphique.
4. Ton des légendes (sobre, tendre, humoristique) et part de texte des commentaires reprise telle quelle.
5. Découpage en chapitres : **par lieu (proposé par défaut)**, par jour, ou les deux.

Les « styles » sont des **préréglages conçus à la main** (palette, polices, motifs décoratifs, densité) ; les aperçus sont rendus avec ces mêmes préréglages, donc sans photos d'exemple à fabriquer. Huit préréglages au départ. [Mon choix]

> Conséquence à connaître : avec 1 500 à 2 000 photos, l'album n'en contiendra qu'une fraction. La sélection (votes, qualité, doublons) est donc le cœur de la génération, pas un détail.

### 5.9 Génération
Les paramètres chiffrés ci-dessous sont des **valeurs par défaut à régler sur le vrai voyage**. [Mon choix]

1. **Chapitres (calculés avant la sélection), dans cet ordre de priorité :**
   - **Lieu :** en parcourant les photos par date, un nouveau lieu commence quand une photo géolocalisée s'éloigne de plus de 5 km du centre du lieu courant.
   - **Photos sans GPS :** elles prennent le lieu de la photo géolocalisée la plus proche dans le temps, si elle est à moins de 3 h ; sinon elles passent aux règles « jour » et « écart de temps ».
   - **Jour :** un lieu visité sur plusieurs jours est coupé par jour quand il contient trop de photos retenues (plus de 24 par défaut).
   - **Écart de temps :** à l'intérieur d'un jour ou d'un lieu sans GPS, un écart de plus de 4 h ouvre un nouveau chapitre.
   - Un chapitre de moins de 4 photos retenues est fusionné avec son voisin le plus proche dans le temps.
2. **Sélection :** chaque photo reçoit un score = votes du groupe (somme des +1, 0, −1) + bonus si elle a un commentaire + score de qualité de l'IA.
   - Les photos jugées mauvaises par la majorité des votants sont écartées, sauf si elles portent un commentaire.
   - Les photos commentées (et non rejetées par la majorité) sont **toujours gardées** : le commentaire est un souvenir.
   - Le nombre total de photos visé = pages visées × photos par page. Il est réparti entre les chapitres **proportionnellement au poids de chaque chapitre** (somme des scores de ses photos), avec au moins une page par chapitre. Dans chaque chapitre, on garde les **mieux notées** jusqu'à atteindre son quota : donc plusieurs photos par chapitre, pas une seule.
   - **Quasi-doublons :** on ne les élimine pas d'office. La deuxième photo d'un même groupe voit son score divisé par 2, la troisième par 4. Deux photos très aimées et semblables peuvent donc toutes deux rester, pas la troisième. [Décidé : garder les mieux notées, pas seulement la meilleure]
3. **Composition :** un modèle de texte (classe Sonnet) reçoit, **chapitre par chapitre**, les fiches, les noms de lieux, les votes, les commentaires et les réponses au questionnaire, et renvoie un document d'album en JSON. Il **choisit des modèles de page et remplit leurs emplacements**, il ne donne pas de coordonnées. Le moteur de mise en page place ensuite les éléments. Le JSON est validé par un schéma ; en cas d'échec, nouvel essai puis chapitre marqué « à régénérer ». [Mon choix : plus fiable que des coordonnées produites par l'IA]
4. **Régénérer :** bouton avec zone « qu'est-ce qui ne va pas ? ». La demande est transmise au modèle ; régénération de tout l'album, d'un chapitre ou d'une page. Les anciennes versions sont conservées. Le détail de cette boucle sera précisé plus tard. [Décidé]

### 5.10 Brouillons, propositions, version finale
- Le **brouillon commun** généré par l'IA est visible de tous, en lecture seule.
- « Modifier » crée une **copie personnelle**, éditée dans l'espace de la personne (enregistrement automatique).
- « Pousser » publie une copie comme **proposition** visible du groupe. Les membres peuvent liker les propositions. Le **créateur désigne la version finale**. [Décidé : copies et poussée ; mon choix : likes et choix du créateur, validés par le porteur]
- Régénérer le brouillon commun ne touche pas aux copies personnelles.

### 5.11 Éditeur de pages
- **Par page :** déplacer et redimensionner photos et blocs de texte ; modifier titres et légendes ; changer la police ; remplacer une photo ; changer de modèle de page ; ajouter ou supprimer une page.
- **Réglages globaux de l'album** [Décidé : idée du porteur] : un bandeau latéral qui s'ouvre et agit sur tout l'album : familles de police des titres et des textes (5 à 6 familles choisies, dont une calligraphique), tailles de texte de base, couleur ou texture de fond, couleur d'accent, marges, densité. Ce sont des « jetons de style » stockés dans l'album ; une modification faite sur une page l'emporte sur le réglage global, avec un bouton « revenir au réglage global » par page.
- L'import de polices personnelles, les cadres libres et les formes viendront après.
- L'éditeur manipule des éléments HTML positionnés, pas un canevas bitmap : le **même rendu** sert à l'éditeur, à la lecture et au PDF. [Mon choix]

### 5.12 Lecture et export
- **Album à feuilleter** sur le web, par double page, pour tous les membres.
- **Export PDF en v1 :** impression du navigateur depuis le même rendu HTML (règle CSS de page A4 paysage), donc gratuit et sans serveur. Un export côté serveur (navigateur sans interface de Cloudflare) viendra plus tard si la qualité ou la fiabilité l'exige. Format : **A4 paysage, sans fond perdu**, marges de sécurité, facile à faire imprimer en papeterie. [Mon choix]

## 6. Modèle de données (esquisse)

`users`, `albums`, `memberships(role)`, `photos(taken_at, taken_at_source: exif|filename|file|manual, order_key, phash, content_hash, uploader, r2_key, thumb_key, lat?, lng?, place_id?)`, `places(album_id, name, centre_lat, centre_lng)`, `photo_analysis(photo_id, summary, tags, quality, has_people, landmark_hint?)`, `votes(photo_id, user_id, value ∈ {-1, 0, +1})`, `comments(photo_id?, day?, user_id, text)`, `questionnaires(album_id, answers)`, `drafts(album_id, owner_id?, kind: ai|personal|proposal, parent_id, doc JSON, created_at)`, `draft_likes`, `albums.final_draft_id`.

Le **document d'album** : un bloc `theme` (jetons de style globaux), puis une liste de pages ; chaque page a un modèle, des éléments (`photo` avec `photo_id` et cadrage, `text` avec contenu et styles éventuels qui l'emportent sur le thème) et des positions en millimètres sur la page A4 paysage. Le schéma exact est à fixer par le builder.

## 7. Sécurité et vie privée
Au début, l'application sert uniquement à la famille ; le niveau de protection est donc volontairement simple, avec une porte de sortie vers plus strict.
- **Photos :** stockées dans R2 sous des noms **aléatoires impossibles à deviner** (au moins 128 bits) et servies directement par R2 sur un sous-domaine du porteur, sans passer par le Worker. Toute adresse de photo est construite par une seule fonction du code, ce qui permet de passer plus tard à des adresses signées avec vérification d'appartenance sans tout réécrire. Limite assumée : quiconque a l'adresse exacte d'une photo peut la voir.
- Les listes de photos, les votes, les commentaires et les albums ne sont accessibles qu'aux membres connectés, via le Worker ; pas de lien public d'album.
- **Mots de passe** (comptes et albums) : jamais stockés en clair ; hachés **avec sel** par le Worker avec la fonction PBKDF2 de l'API de cryptographie intégrée (WebCrypto), sans bibliothèque. À vérifier à la construction : que le coût de calcul tienne dans les 10 ms de CPU du plan gratuit ; sinon, réduire le nombre d'itérations ou, au pire, prendre le plan payant. Un simple SHA sans sel est exclu : trop faible, même pour une famille.
- Le GPS n'est visible que des membres ; seules les coordonnées du centre d'un lieu partent vers le service de géocodage.
- Les miniatures analysées sont envoyées à l'API Claude : le porteur et les autres membres doivent en être informés.

## 8. Livraison par étapes
1. Fondations : comptes, albums, invitation, déploiement ; **guide pas à pas pour relier le domaine du porteur à l'application**.
2. Envoi des photos (réduction, date et GPS, chaîne de repli, reprise) et chronologie avec correction.
3. Votes, commentaires et mode tri rapide.
4. Analyse IA, regroupement des doublons, lieux et noms de lieux.
5. Questionnaire, chapitres, sélection, génération, régénération, lecture à feuilleter.
6. Copies personnelles, éditeur avec réglages globaux, propositions, version finale.
7. Export PDF par impression du navigateur.

Après la v1 : page « carte du voyage », export PDF côté serveur, adresses de photos signées.

Chaque étape est utilisable seule ; l'étape 3 suffit déjà à un vrai voyage de test.

## 8 bis. Décisions complémentaires (mon choix, issues de la relecture)
- **Questionnaire :** rempli une seule fois par le créateur ; les autres membres voient les réponses. Une nouvelle génération peut le rouvrir.
- **Générer / régénérer le brouillon commun :** possible pour tout membre, avec confirmation, une génération à la fois par album, et un plafond d'appels d'IA par album. Chaque génération crée une nouvelle version ; rien n'est écrasé.
- **Supprimer une photo :** tout membre du groupe, par exemple pour retirer une photo privée. La suppression est réversible pendant 30 jours, par la personne qui a envoyé la photo ou celle qui l'a supprimée. [Décidé le 26 décembre 2026] Un album déjà généré qui référence une photo supprimée affiche un emplacement vide à remplacer.
- **Photos ajoutées après une génération :** elles apparaissent dans la chronologie et comptent à la génération suivante ; les brouillons existants ne changent pas.
- **Quasi-doublons :** les copies d'une même image (WhatsApp, recompression) partent à la corbeille après chaque envoi. On garde la mieux datée, puis la plus grande, et elle récupère les votes et souvenirs des copies. Une photo restaurée n'est plus prise pour un doublon. Deux prises visiblement différentes restent, même à quelques secondes d'intervalle. [Décidé le 26 décembre 2026]

## 9. Laissé au builder
Cadriciel (proposition : React + Vite et une API Hono dans un Worker, à confirmer), bibliothèque de glisser-déposer et de redimensionnement, bibliothèque de feuilletage, service de géocodage inverse, bibliothèque de lecture EXIF, réglage fin des seuils de la section 5.9, choix exact des modèles Claude (vérifier les identifiants à jour), gestion des photos HEIC sur navigateurs qui ne les lisent pas, schéma exact du document d'album, catalogue des modèles de page et des huit préréglages de style.

## 9 bis. Style de l'interface
Sobre. L'interface suit les règles d'Emil Kowalski, installées dans `.claude/skills` depuis `emilkowalski/skills`. [Décidé]

## 10. Questions encore ouvertes pour le porteur
- Le domaine est-il bien géré dans Cloudflare (tableau de bord, liste des sites) ?
- ~~Les photos du voyage sont-elles des originaux avec localisation ?~~ **Réponse du porteur : surtout des originaux.** Les chapitres par lieu fonctionneront donc bien ; la chaîne de repli des dates (5.2) ne sert que pour les quelques photos reçues par messagerie. [Décidé]
- Un plafond de dépenses mensuel pour l'IA ?
- A4 paysage convient-il à la papeterie visée ?
