# Décisions prises pendant le plan 1

Chaque ligne dit ce qui a été décidé, pourquoi, et ce que ça coûte si c'était une erreur.

## Avant de commencer

- Pas d'attente de relecture du plan — le porteur a demandé explicitement d'exécuter — coût si faux: reprise de décisions listées dans le plan
- Branche feat/fondations dans album/, pas de worktree séparé — dépôt neuf, le porteur veut travailler dans album/ — coût : nul
- Exécution en ligne, un seul relecteur final — les tâches partagent types et schéma — coût : défauts vus plus tard

## Tâche 1

- @cloudflare/vite-plugin en version 1 — la version 2 ignore wrangler.jsonc, format que wrangler et l'outil de test lisent — coût : migration à faire un jour

## Tâche 3

- Le commit de la tâche 3 contient aussi les tests (rouges) de la tâche 4 — écrits trop tôt — coût : un commit intermédiaire rouge

## Tâche 7

- ReadExif prend un ArrayBuffer et non un Blob — les octets sont déjà lus pour l'empreinte — coût : nul
- QueueDeps ajoute hash et wait — injectés pour les tests — coût : nul
- Api.ts et ses tests écrits ici et non en tâche 8 — la file dépend d'ApiError — coût : nul

## Tâche 8

- Lucide-react ajouté pour les icônes — un jeu d'icônes homogène plutôt que des dessins maison — coût : une dépendance, seules les icônes importées sont embarquées
- ImageBaseUrl renvoyé par /api/auth/me — le site apprend l'adresse des images sans recompilation — coût : nul
- Button/Field/Dialog/Shell regroupés dans src/ui/controls.tsx et NewAlbum/Join dans AlbumForms.tsx — petits composants liés — coût : découpage à refaire si le fichier grossit
- Serveur local lancé à la main, sans launch.json — l'outil le veut dans sidequest/, hors du dossier autorisé — coût : nul

## Tâche 9

- À la souris on glisse directement, sans appui long de 300 ms — l'appui long n'a de sens qu'au doigt, où il distingue du défilement — coût : nul
- Préparation des images dans un Web Worker (hors plan) — mesuré : 1 s par encodage dès que l'onglet passe en arrière-plan, contre 30 à 80 ms dans un Worker — coût : un fichier de plus ; repli sur le fil principal si OffscreenCanvas manque (iOS < 16.4)
- Decide() écrit ici et non en tâche 10 — la visionneuse utilise la même règle de balayage — coût : nul
- La photo ouverte est dans l'adresse (?photo=) — le bouton retour du téléphone ferme la visionneuse — coût : nul

## Tâche 10

- Deck.choose() sans valeur — la pile ne gère que l'ordre, la page envoie l'avis — coût : nul
- Deck.sync() ajouté (hors plan) — sans lui, des photos ajoutées ou supprimées par les autres pendant le tri seraient ignorées jusqu'au rechargement — coût : nul
- Compteurs marqués périmés et non relus à chaque vote ; rafraîchissement pendant l'envoi toutes les 60 s — chaque relecture parcourt toutes les photos et l'offre gratuite D1 limite les lignes lues par jour — coût : compteurs de la liste d'albums mis à jour à la visite suivante seulement
- Messages en haut de l'écran — en bas ils couvraient les boutons de tri — coût : nul

## Tâche 11

- Réglages dans une fenêtre et non étalés dans la page — la page groupe reste courte pour ceux qui ne sont pas créateurs — coût : nul
- Requêtes du détail d'album et de la chronologie réécrites — mesuré à 2 000 photos et 4 personnes : 92 000 lignes lues par visite complète, contre 62 000 après ; l'offre gratuite en permet 5 millions par jour — coût : coverKey n'est plus dans le détail d'un album (aucun écran ne l'utilisait) ; les écrans se rafraîchissent au plus toutes les 2 minutes
- Conseil WhatsApp et iPhone affiché une fois, au premier envoi sur chaque appareil — la spec le demande « à l'envoi » et il manquait — coût : un toucher de plus la première fois
- Le nouveau mot de passe donné par le script est définitif — pas de page pour changer son mot de passe en v1 — coût : une personne ne peut pas choisir elle-même un autre mot de passe après une réinitialisation
- Un album supprimé se récupère par une commande, pas par un bouton — rare et réservé au créateur — coût : il faut l'ordinateur du porteur

## Relecture finale

- Adresse album.geoffreyprevot.com et non geoffreyprevot.com/album — même modèle que portfolio, et la racine du domaine n'a aucun site — coût : un réglage à changer
- Blocage d'un compte pendant 15 min par qui connaît l'e-mail, e-mail déjà pris révélé à l'inscription — acceptable en famille — coût : gêne passagère
- Pas de bouton pour quitter un album ni retirer un membre, pas de décalage d'heure en lot, pas de réordonnancement au clavier (« Changer la date » le remplace) — hors spec — coût : à ajouter si le besoin apparaît
- Temps de calcul réel et doublons iPhone — à mesurer sur le vrai site — coût : plan payant à 5 $ si la limite est atteinte
- Deux personnes déplacent en même temps, le dernier gagne — décidé dans la spec — coût : nul

## Petits défauts laissés pour plus tard

- État de l'envoi invisible hors de l'album (l'avertissement de fermeture, lui, est corrigé)
- TakenAt sans bornes côté serveur
- PlacePhoto peut déborder sur le lendemain dans les 2 dernières ms du jour
- Page d'accueil, 28 000 lignes lues par album de 2 000 photos
- Écran maintenu allumé non redemandé au retour sur la page
- GIF, TIFF et DNG annoncés comme « vidéo ou document »
- Un déplacement pendant un rafraîchissement peut s'afficher à l'ancienne place jusqu'à la relecture suivante
