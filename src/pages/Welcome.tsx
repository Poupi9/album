import '@fontsource/antonio/600.css';
import '@fontsource/kaushan-script/400.css';
import { Link } from 'wouter';
import '../styles/welcome.css';

/** La page d'accueil, en affiche, que voit une personne non connectée. */
export function Welcome() {
  return (
    <div className="welcome">
      <header className="welcome-nav">
        <Link href="/connexion">Se connecter</Link>
        <Link href="/inscription" className="welcome-signup">
          Créer un compte
        </Link>
      </header>
      <main className="poster">
        <h1>
          <span className="poster-script">
            <span>Notre album</span> <span>d’Afrique du Sud !</span>
          </span>
        </h1>
        <img
          src="/pere-noel.png"
          alt="Le père Noël, les deux mains levées, l’air surpris"
          width={900}
          height={1200}
        />
        <p className="poster-side poster-left" aria-hidden="true">
          Joyeux Noël à tous
        </p>
        <p className="poster-side poster-right" aria-hidden="true">
          Ho-ho-ho
        </p>
        <p className="poster-foot">
          <span>Vos photos</span>
          <span>Vos souvenirs</span>
          <span>Un seul album</span>
        </p>
      </main>
    </div>
  );
}
