# Album, plan 1 : comptes, photos, chronologie, votes et tri rapide

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une application utilisable pour un vrai voyage : la famille se connecte, dépose ses photos, corrige la chronologie, vote en « swipe » et commente.

**Architecture:** Un seul Worker Cloudflare sert l'API (Hono) et le site (React). D1 garde les données, R2 les images. Le navigateur lit date et GPS, réduit chaque photo, puis envoie deux JPEG. La logique délicate (dates, ordre, geste) vit dans des fonctions pures testées ; l'interface est vérifiée dans un vrai navigateur.

**Tech Stack:** TypeScript, Hono, zod, React 19, Vite 8, `@cloudflare/vite-plugin`, wrangler 4, D1, R2, TanStack Query, wouter, motion, exifr, heic-to, sonner, Vitest 5 + `@cloudflare/vitest-plugin`.

**Spec:** `docs/superpowers/specs/2026-12-23-album-design.md` (étapes 1 à 3 de la section 8)

**Suite :** plan 2 = analyse IA, lieux, questionnaire, génération, lecture (étapes 4 et 5). Plan 3 = éditeur, propositions, PDF (étapes 6 et 7). Ils demandent une clé d'API Claude et de vraies photos pour régler les seuils.

## Global Constraints

- Interface en français, tutoiement. Titres et boutons en casse de phrase.
- Tout reste dans `album/`. Travail sur la branche `feat/fondations`.
- Plan gratuit Cloudflare : 10 ms de CPU et 50 sous-requêtes par requête ; D1 : 100 paramètres liés par requête SQL au maximum.
- Image « album » : grand côté 2 500 px, JPEG. Miniature : grand côté 512 px, JPEG. Aucun original conservé.
- Noms d'objets R2 aléatoires, 128 bits au moins ; toute adresse d'image sort de la seule fonction `photoUrl(key)`.
- Mots de passe : PBKDF2-SHA256 avec sel, 50 000 tours (mesuré : 6 ms, contre 12 ms à 100 000), nombre de tours écrit dans le hachage.
- Vote : -1, 0, +1 ; absence de ligne = pas encore vue.
- `taken_at` et `sort_at` : heure locale de la prise de vue, écrite comme si elle était en UTC, en millisecondes. Affichage toujours avec `timeZone: 'UTC'`.
- Date incertaine = `taken_at_source` vaut `filename` ou `file`.
- Suppression de photo : par son auteur seulement, réversible 30 jours.
- Non-membre : réponse 404 sur tout ce qui touche un album, jamais 403 (ne pas révéler qu'il existe).
- Style sobre, règles des skills `emil-design-eng`, `gestures`, `mobile-native` (dans `.claude/skills`) : `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, animations d'interface sous 300 ms, uniquement `transform` et `opacity`, `:active` à `scale(0.97)`, aucune animation sur une action au clavier, `:hover` seulement sous `(hover: hover) and (pointer: fine)`, champs à 16 px, cibles de 44 px, `100dvh`, `prefers-reduced-motion` respecté.

## Review Focus

1. Photos HEIC d'iPhone déposées dans Chrome sur Mac : converties, avec leur date et leur position. (Tâche 7)
2. Rafale : plusieurs photos à la même seconde ; déplacer une photo entre deux d'entre elles doit marcher. (Tâche 5)
3. Envoi interrompu puis mêmes 500 photos resélectionnées : seules les manquantes partent ; une photo supprimée puis renvoyée revient. (Tâches 4 et 7)
4. Réseau coupé pendant le tri : aucun choix perdu en silence, la photo revient dans la pile. (Tâche 10)
5. Un compte non membre qui connaît un identifiant de photo ou d'album n'obtient rien. (Tâches 3 à 6)

## Fichiers

| Chemin | Rôle |
|---|---|
| `wrangler.jsonc`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json` | Configuration ; deux projets de test, `worker` et `client` |
| `migrations/0001_init.sql` | Schéma D1 |
| `shared/types.ts` | Types échangés entre API et site |
| `shared/order.ts`, `shared/days.ts` | Placement dans la chronologie, regroupement par jour |
| `worker/index.ts` | Assemblage des routes, tâche planifiée |
| `worker/http.ts` | Type `App`, erreurs JSON, `requireUser`, `requireMember` |
| `worker/password.ts`, `auth.ts`, `albums.ts`, `photos.ts`, `feedback.ts`, `purge.ts` | Un domaine par fichier |
| `src/api.ts` | Client HTTP typé, `ApiError` |
| `src/upload/*` | `fileDate.ts`, `exif.ts`, `image.ts`, `dhash.ts`, `queue.ts` |
| `src/timeline/*`, `src/sort/*` | Glisser dans la chronologie, tri rapide |
| `src/pages/*`, `src/ui/*`, `src/styles/*` | Écrans, composants, jetons de style |
| `scripts/reset-password.mjs`, `docs/deploiement.md` | Dépannage d'un compte, mise en ligne et domaine |

---

### Task 1: Socle

**Files:**
- Create: `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.gitignore`, `migrations/0001_init.sql`, `worker/index.ts`, `worker/http.ts`, `src/main.tsx`
- Test: `test/worker/health.test.ts`, `test/worker/setup.ts`

**Interfaces:**
- Produces: bindings `DB: D1Database`, `PHOTOS: R2Bucket`, vars `IMAGE_BASE_URL: string` (défaut `/img`), `SIGNUP_CODE?: string`. `type App = { Bindings: Env; Variables: { user: { id: string; email: string; name: string } } }`. `fail(status, code, message): never` donne `{ error: { code, message } }`. Commandes `npm test`, `npm run typecheck`, `npm run dev`, `npm run build`.

Schéma (`0001_init.sql`) :
`users(id, email UNIQUE NOCASE, name, password_hash, created_at)` ; `sessions(token_hash PK, user_id, expires_at)` ; `login_attempts(key, at)` ; `albums(id, title, start_date?, end_date?, theme, invite_code UNIQUE, password_hash, creator_id, created_at, deleted_at?)` ; `memberships(album_id, user_id, role CHECK creator|member, joined_at, PK(album_id,user_id))` ; `photos(id, album_id, uploader_id, file_name, content_hash, phash, taken_at INTEGER, taken_at_source CHECK exif|filename|file|manual, sort_at INTEGER, lat?, lng?, width, height, album_key, thumb_key, created_at, deleted_at?, UNIQUE(album_id, uploader_id, content_hash))`, index `(album_id, sort_at, id)` ; `votes(photo_id, user_id, value CHECK IN (-1,0,1), updated_at, PK(photo_id,user_id))` ; `comments(id, album_id, photo_id?, day?, user_id, text, created_at, CHECK((photo_id IS NULL) <> (day IS NULL)))`.

- [ ] **Step 1: Test** : `GET /api/health` → 200 `{ ok: true }` ; `GET /api/inconnu` → 404 `{ error: { code: 'not_found' } }` ; une insertion dans `votes` avec `value = 2` est rejetée par D1.
- [ ] **Step 2: Run** `npm test` → FAIL
- [ ] **Step 3: Implémenter** la configuration, la migration et le Worker minimal.
- [ ] **Step 4: Run** `npm test` → PASS ; `npm run typecheck` et `npm run build` sans erreur.
- [ ] **Step 5: Commit** `feat: socle Worker, D1, R2 et site React`

### Task 2: Comptes

**Files:**
- Create: `worker/password.ts`, `worker/auth.ts`
- Modify: `worker/index.ts`, `worker/http.ts`
- Test: `test/worker/auth.test.ts`, `test/worker/helpers.ts`

**Interfaces:**
- Produces: `hashPassword(password: string, iterations = 50_000): Promise<string>` au format `pbkdf2$50000$<sel b64>$<hash b64>` ; `verifyPassword(password, stored): Promise<boolean>` ; middleware `requireUser`. Routes `POST /api/auth/signup {email, name, password, code?}`, `POST /api/auth/login {email, password}`, `POST /api/auth/logout`, `GET /api/auth/me` → `{ user }`. Cookie `album_session`, HttpOnly, SameSite=Lax, Secure sauf en http local, 90 jours ; seul son SHA-256 est stocké.
- Aide de test : `signUp(name): Promise<Client>` où `Client` a `get/post/put/patch/del(path, body?)` avec cookie.

Décision : si `SIGNUP_CODE` est défini, l'inscription exige ce code **ou** un code d'invitation d'album valide. Le site est public ; sans cela, n'importe qui remplirait le stockage.

- [ ] **Step 1: Tests** :
  - `hashPassword` deux fois sur le même mot de passe donne deux valeurs différentes, toutes deux vérifiées ; un mauvais mot de passe est refusé ; un hachage fait à 1 000 tours se vérifie toujours.
  - inscription → cookie posé, `me` renvoie l'utilisateur, la réponse ne contient jamais `password_hash`.
  - e-mail déjà pris, même avec une autre casse → 409 `email_taken` ; mot de passe de moins de 8 caractères → 400.
  - connexion avec mauvais mot de passe et avec e-mail inconnu → même 401 `bad_credentials`.
  - 10 échecs en 15 min pour un e-mail → 429 `too_many_attempts`, même avec le bon mot de passe.
  - déconnexion → `me` répond 401 avec l'ancien cookie ; session expirée → 401.
  - `SIGNUP_CODE` défini : sans code → 403 `signup_closed` ; avec le code → 201.
- [ ] **Step 2: Run** `npx vitest run test/worker/auth.test.ts` → FAIL
- [ ] **Step 3: Implémenter** avec WebCrypto, comparaison à temps constant.
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: comptes et sessions`

### Task 3: Albums et groupe

**Files:**
- Create: `worker/albums.ts`, `shared/types.ts`
- Test: `test/worker/albums.test.ts`

**Interfaces:**
- Produces: `requireMember` (paramètre `:albumId`, pose `album: AlbumRow` et `role` dans le contexte, sinon 404). `THEMES = ['montagne','mer','ville','campagne','neige','desert']`. Types `AlbumSummary { id, title, startDate, endDate, theme, role, memberCount, photoCount, coverKey: string|null, seenCount }`, `AlbumDetail extends AlbumSummary { inviteCode, members: { id, name, role, photoCount, seenCount }[] }`.
- Routes : `GET /api/albums` ; `POST /api/albums {title, startDate?, endDate?, theme, password}` ; `POST /api/albums/join {code, password}` ; `GET|PATCH|DELETE /api/albums/:albumId`. Code d'invitation : 8 caractères sans ambiguïté (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), accepté en minuscules et avec espaces ou tirets.

- [ ] **Step 1: Tests** :
  - créer → rôle `creator`, code de 8 caractères ; l'album apparaît dans la liste du créateur, pas dans celle d'un autre.
  - rejoindre avec bon code et bon mot de passe → rôle `member` ; mauvais mot de passe et code inconnu → même 401 `bad_invite` ; rejoindre deux fois → 200, un seul membre ajouté ; 10 échecs → 429.
  - non-membre : `GET`, `PATCH`, `DELETE` → 404.
  - membre simple : `PATCH` et `DELETE` → 403 `creator_only` ; le créateur change titre et mot de passe, l'ancien ne marche plus.
  - `DELETE` par le créateur → disparaît de toutes les listes, `GET` → 404.
  - fin avant début → 400.
- [ ] **Step 2: Run** `npx vitest run test/worker/albums.test.ts` → FAIL
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: albums, invitation et rôles`

### Task 4: Photos, côté serveur

**Files:**
- Create: `worker/photos.ts`, `worker/purge.ts`
- Test: `test/worker/photos.test.ts`, `test/worker/purge.test.ts`

**Interfaces:**
- Produces: `PhotoMeta { fileName, contentHash (64 hex), phash (16 hex), takenAt, takenAtSource: 'exif'|'filename'|'file', lat?, lng?, width, height }`. `Photo { id, uploaderId, fileName, takenAt, takenAtSource, sortAt, lat, lng, width, height, albumKey, thumbKey, phash, likes, dislikes, commentCount, myVote: -1|0|1|null }`.
- Routes : `POST /api/albums/:albumId/photos` (multipart : `meta` JSON, `album` JPEG ≤ 8 Mo, `thumb` JPEG ≤ 1 Mo) → 201 `{ id, status: 'created' }` ou 200 `{ id, status: 'duplicate'|'restored' }` ; `GET …/photos?cursor=` → `{ photos, nextCursor }`, 500 par page, ordre `(sort_at, id)` ; `GET …/photos/hashes` → `{ hashes }` (les miennes, non supprimées) ; `DELETE /api/photos/:photoId` ; `POST /api/photos/:photoId/restore` ; `GET …/trash` → mes photos supprimées avec `deletedAt` ; `GET /img/:key`, cache immuable d'un an. `requirePhoto` : photo + appartenance, sinon 404. `purge(env, now): Promise<void>`, appelée par le cron quotidien `0 3 * * *`.

- [ ] **Step 1: Tests** :
  - envoi → la photo est listée, les deux images se lisent par `/img/…`, clé d'au moins 32 caractères hexadécimaux.
  - même contenu renvoyé par la même personne → `duplicate`, une seule ligne ; par une autre personne → `created`.
  - supprimée puis renvoyée → `restored`, votes et commentaires conservés.
  - un fichier qui n'est pas un JPEG (octets `FF D8 FF` absents) → 400 ; latitude 91 → 400.
  - 501 photos (insérées en base) → deux pages, sans trou ni doublon, même avec des `sort_at` identiques.
  - non-membre : lister, envoyer, supprimer → 404 ; membre non auteur : supprimer → 403 `uploader_only`.
  - supprimer → absente de la liste, présente dans la corbeille ; restaurer → de retour.
  - `purge` : photo supprimée il y a 31 jours → ligne et objets R2 effacés ; 29 jours → intacte ; album supprimé il y a 31 jours → tout effacé ; sessions et essais périmés effacés.
- [ ] **Step 2: Run** `npx vitest run test/worker/photos.test.ts test/worker/purge.test.ts` → FAIL
- [ ] **Step 3: Implémenter**. Si l'écriture en base échoue après R2, effacer les deux objets.
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: envoi, liste, corbeille et purge des photos`

### Task 5: Ordre de la chronologie

**Files:**
- Create: `shared/order.ts`, `shared/days.ts`
- Modify: `worker/photos.ts`
- Test: `test/client/order.test.ts`, `test/client/days.test.ts`, `test/worker/move.test.ts`

**Interfaces:**
- Produces: `type Slot = { id: string; sortAt: number }` ; `placePhoto(day: Slot[], movedId: string, anchorId: string, side: 'before'|'after'): Slot[]` renvoie seulement les lignes à changer ; `dayOf(ms: number): string` → `'2026-07-15'` ; `groupByDay<T extends {sortAt:number}>(photos: T[]): { day: string; photos: T[] }[]`.
- Routes : `POST /api/photos/:photoId/move { anchorId, side }` et `{ at: number }` (date choisie à la main) → `{ changed: Slot[] }`. La photo déplacée passe à `taken_at_source = 'manual'` ; `taken_at` ne change jamais.

Algorithme de `placePhoto` : la journée est celle de l'ancre. Entre deux voisines séparées d'au moins 2 ms, prendre le milieu. En fin de journée, voisine + 1 s, borné à 23:59:59.999 ; en début, voisine − 1 s, borné à minuit. Sans place, voisine + 1 ms, puis pousser les suivantes de 1 ms tant que l'ordre n'est pas strict.

- [ ] **Step 1: Tests** : milieu entre deux ; premier et dernier du jour restent dans le jour ; insertion entre deux photos à la même milliseconde (rafale de 4) puis tri par `(sortAt, id)` → ordre voulu ; ancre = photo elle-même → `[]` ; 50 insertions successives au même endroit gardent le bon ordre. API : le déplacement est visible par un autre membre ; ancre d'un autre album → 404 ; non-membre → 404 ; `at` place la photo dans le bon jour et enlève « date incertaine ».
- [ ] **Step 2: Run** `npx vitest run order days move` → FAIL
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: correction manuelle de la chronologie`

### Task 6: Votes et commentaires, côté serveur

**Files:**
- Create: `worker/feedback.ts`
- Test: `test/worker/feedback.test.ts`

**Interfaces:**
- Produces: `PUT /api/photos/:photoId/vote { value: -1|0|1|null }` (`null` = redevient « pas vue ») ; `GET|POST /api/photos/:photoId/comments { text }` ; `GET|POST /api/albums/:albumId/day-comments { day, text }` ; `DELETE /api/comments/:commentId`. `Comment { id, userId, userName, text, createdAt, day: string|null }`. Texte : 1 à 2 000 caractères après `trim`.

- [ ] **Step 1: Tests** : voter deux fois garde le dernier choix ; `0` compte comme vue, sans changer j'aime ni je n'aime pas ; `null` rend `myVote: null` ; `2` → 400 ; compteurs justes à deux votants ; commentaire de photo compté dans `commentCount` ; commentaire de jour listé par jour ; `day` invalide (`2026-02-30`) → 400 ; texte vide → 400 ; supprimer le commentaire d'un autre → 403 ; non-membre partout → 404 ; `seenCount` de l'album suit les votes.
- [ ] **Step 2: Run** `npx vitest run test/worker/feedback.test.ts` → FAIL
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: votes et commentaires`

### Task 7: Préparation des photos dans le navigateur

**Files:**
- Create: `src/upload/fileDate.ts`, `src/upload/exif.ts`, `src/upload/dhash.ts`, `src/upload/image.ts`, `src/upload/queue.ts`
- Test: `test/client/fileDate.test.ts`, `exif.test.ts`, `dhash.test.ts`, `image.test.ts`, `queue.test.ts`

**Interfaces:**
- Produces: `resolveDate({ exif?: number, fileName: string, lastModified: number }): { takenAt: number; source: 'exif'|'filename'|'file' }` ; `readExif(file: Blob): Promise<{ takenAt?: number; lat?: number; lng?: number }>` ; `dhash(gray: Uint8Array /* 9×8 */): string` ; `fitWithin(w, h, max): { width, height }` (n'agrandit jamais) ; `prepareImage(file: File): Promise<{ album: Blob; thumb: Blob; width; height; phash }>` ; `isPhoto(file): boolean` ; `class UploadQueue` : `add(files)`, `retryFailed()`, `subscribe(fn)`, `state: { total, done, skipped, failed: { name, reason }[], active }`, trois envois à la fois, trois essais avec attente croissante, dépendances injectées (`knownHashes`, `prepare`, `send`).

- [ ] **Step 1: Tests** :
  - `resolveDate` : EXIF l'emporte ; `PXL_20260715_143022123.jpg`, `IMG_20260715_143022.jpg`, `20260715_143022.jpg` → 14:30:22, `filename` ; `IMG-20260715-WA0012.jpg` → midi ce jour-là, `filename` ; `WhatsApp Image 2026-07-15 at 14.30.22.jpeg` → `filename` ; `IMG_4821.HEIC` et `IMG_20261345_000000.jpg` (date impossible) → `file`.
  - `readExif` sur un JPEG de test avec `DateTimeOriginal 2026:07:15 14:30:22` et GPS sud/ouest → heure locale exacte quel que soit le fuseau de la machine (`TZ=Asia/Tokyo`), coordonnées négatives ; JPEG sans EXIF et fichier illisible → `{}` sans exception ; GPS `0,0` ignoré.
  - `dhash` : image identique → même valeur de 16 hex ; dégradés opposés → distance 64.
  - `fitWithin(4000,3000,2500)` → 2500×1875 ; `(800,600,2500)` → inchangé.
  - `isPhoto` : `.MOV` et PDF → faux ; `.HEIC` sans type MIME → vrai.
  - `UploadQueue` : jamais plus de trois à la fois ; empreinte déjà connue → `skipped`, pas d'envoi ; deux fichiers identiques dans la même sélection → un envoi ; échec réseau deux fois puis succès → `done` ; échec définitif → dans `failed`, et `retryFailed` le renvoie ; refus 4xx → pas de nouvel essai ; un fichier en échec n'arrête pas les autres.
- [ ] **Step 2: Run** `npx vitest run --project client` → FAIL
- [ ] **Step 3: Implémenter**. HEIC : `createImageBitmap`, sinon `heic-to` chargé à la demande.
- [ ] **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: lecture des dates, réduction et file d'envoi`

### Task 8: Interface : style, comptes, albums

**Files:**
- Create: `src/styles/tokens.css`, `src/styles/base.css`, `src/api.ts`, `src/App.tsx`, `src/ui/{Button,Field,Dialog,Shell}.tsx`, `src/pages/{Auth,Albums,NewAlbum,Join}.tsx`
- Test: `test/client/api.test.ts`

**Interfaces:**
- Produces: `api.get/post/put/patch/del/upload` ; `class ApiError extends Error { status; code }` ; `photoUrl(key)` ; routes `/connexion`, `/inscription`, `/`, `/nouvel-album`, `/rejoindre/:code?`, `/albums/:id`, `/albums/:id/trier`, `/albums/:id/groupe`. Le thème de l'album pose `data-theme` et ne change que la couleur d'accent : les photos portent la couleur.

- [ ] **Step 1: Test** : réponse 4xx → `ApiError` avec `code` et `message` du serveur ; réseau coupé → `ApiError` de code `network` ; réponse d'erreur non JSON → message générique en français.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implémenter.** **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Vérifier au navigateur** : inscription, création d'un album, lien `/rejoindre/CODE` ouvert sans compte qui ramène à l'invitation après inscription ; largeur 375 px, clair et sombre.
- [ ] **Step 6: Commit** `feat: écrans de connexion et d'albums`

### Task 9: Interface : envoi, chronologie, visionneuse

**Files:**
- Create: `src/pages/Album.tsx`, `src/timeline/{Timeline,DaySection,useReorder}.tsx`, `src/timeline/dropTarget.ts`, `src/upload/UploadPanel.tsx`, `src/viewer/Viewer.tsx`
- Test: `test/client/dropTarget.test.ts`

**Interfaces:**
- Consumes: `UploadQueue`, `groupByDay`, `placePhoto`, routes des tâches 4 à 6.
- Produces: `dropSide(rect: { left; width }, x: number): 'before'|'after'`. Appui long de 300 ms, tolérance de 8 px ; le geste écrit `transform` directement, sans rendu React par mouvement ; défilement automatique près des bords ; Échap annule. Visionneuse : flèches, votes, commentaires, « changer la date », suppression par l'auteur avec « Annuler ».

- [ ] **Step 1: Test** `dropSide` : moitié gauche → `before`, moitié droite → `after`. **Step 2: Run** → FAIL. **Step 3: Implémenter.** **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Vérifier au navigateur** avec de vraies images fabriquées (JPEG avec EXIF, HEIC, photo en portrait par orientation EXIF, nom WhatsApp, vidéo refusée) : ordre, badge et filtre « dates incertaines », déplacement conservé après rechargement, défilement normal au doigt.
- [ ] **Step 6: Commit** `feat: chronologie, envoi et visionneuse`

### Task 10: Mode tri rapide

**Files:**
- Create: `src/sort/decide.ts`, `src/sort/deck.ts`, `src/pages/Sort.tsx`
- Test: `test/client/decide.test.ts`, `test/client/deck.test.ts`

**Interfaces:**
- Produces: `decide({ dx, dy, vx, vy, width, height }): -1|0|1|null` ; `class Deck` : `current`, `next(n)`, `choose(value)`, `undo(): Photo|null`, `putBack(photoId)`, `progress: { seen, total }`.

Règles de `decide` : axe dominant ; horizontal validé à 35 % de la largeur ou 500 px/s dans le même sens ; bas validé à 25 % de la hauteur ou 500 px/s ; haut → `null` ; vitesse opposée au déplacement → `null`.

- [ ] **Step 1: Tests** : droite → 1, gauche → −1, bas → 0, haut et petit geste → `null`, geste rapide et court → validé, geste ramené en arrière → `null`. `Deck` : ne garde que `myVote === null` dans l'ordre de la chronologie ; `undo` ramène la dernière et la progression recule ; `undo` sans historique → `null` ; `putBack` après échec d'enregistrement remet la photo juste après la courante, une seule fois.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implémenter.** Au clavier (← → ↓, Z pour annuler) la carte change sans animation. **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Vérifier au navigateur** : souris, tactile émulé, clavier, commentaire sans quitter le tri, coupure réseau, quitter et reprendre.
- [ ] **Step 6: Commit** `feat: mode tri rapide`

### Task 11: Groupe, dépannage et mise en ligne

**Files:**
- Create: `src/pages/Group.tsx`, `scripts/reset-password.mjs`, `docs/deploiement.md`, `README.md`
- Test: `test/client/resetPassword.test.ts`

**Interfaces:**
- Produces: page groupe (lien d'invitation à copier, avancement du tri par personne, réglages du créateur, corbeille, déconnexion) ; `buildResetSql(email, hash): string` dans `scripts/reset-password.mjs`, usage `npm run reset-password -- papa@exemple.fr [--remote]`.

Décision : pas d'envoi d'e-mail en v1, donc pas de « mot de passe oublié ». Le script donne un mot de passe provisoire et ferme les sessions ouvertes.

- [ ] **Step 1: Test** : le SQL échappe une apostrophe dans l'e-mail ; un hachage fait par le script est accepté par `verifyPassword`. **Step 2: Run** → FAIL. **Step 3: Implémenter.** **Step 4: Run** `npm test` → PASS
- [ ] **Step 5: Vérifier** le guide de mise en ligne avec `npx wrangler deploy --dry-run` ; aucune mise en ligne réelle sans l'accord du porteur.
- [ ] **Step 6: Commit** `feat: page groupe, dépannage et guide de mise en ligne`
