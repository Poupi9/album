# Page d'accueil avant connexion

**But.** Accueillir la famille avec une page de Noël qui dit à quoi sert le site, avant la connexion.

**Ce qu'on voit (`/`, non connecté).** « Se connecter » et « Créer un compte » en haut à droite. Une affiche : père Noël en trame verte, fond crème, grande écriture rouge penchée, titre « Site pour réaliser l'album d'Afrique du Sud ! ».

**Inchangé.** Une fois connecté, `/` montre les albums. Les liens d'invitation et les autres adresses privées renvoient comme avant vers la connexion ou l'inscription.

**Approches.** Une route React dans le site existant (retenue) ; une page HTML séparée aurait demandé de dupliquer la détection de connexion.

**Père Noël.** Image générée pour ce site, puis tramée une fois pour toutes (`scripts/` n'est pas nécessaire). La photo de l'affiche de référence n'est pas reprise.

**Mise en ligne.** Seulement après validation à l'écran.
