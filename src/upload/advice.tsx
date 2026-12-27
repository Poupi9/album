/** Un iPad se présente comme un Mac, mais lui a un écran tactile. */
export const isIOS = (userAgent: string, touchPoints: number): boolean =>
  /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && touchPoints > 1);

/** Sur iPhone l'attente surprend à chaque fois : on la rappelle à chaque ajout. */
export const needsAdvice = ({ seen, ios }: { seen: boolean; ios: boolean }): boolean => ios || !seen;

/** Ce qu'il faut savoir avant d'ouvrir la galerie : ensuite le site ne peut plus rien afficher. */
export function Advice({ seen, ios }: { seen: boolean; ios: boolean }) {
  return (
    <>
      {ios && (
        <p>
          <strong>Choisis 20 à 30 photos à la fois.</strong> Après la coche bleue, ton iPhone les prépare
          sans rien afficher : environ 1 seconde par photo, patiente.
        </p>
      )}
      {!seen && (
        <>
          <p>
            Prends tes photos dans ta galerie plutôt que dans WhatsApp, qui efface leur date et leur
            lieu.
          </p>
          <p>
            Sur iPhone, touche « Options » dans la fenêtre de choix et laisse la position activée : elle
            servira à former les chapitres de l'album.
          </p>
        </>
      )}
    </>
  );
}
