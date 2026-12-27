import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { acceptInvitation, messageOf } from '../data.ts';
import { Loading } from '../ui/controls.tsx';

/** Le lien reçu, une fois la personne connectée : elle entre tout de suite. */
export function Invitation({ token }: { token: string }) {
  const [, navigate] = useLocation();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    acceptInvitation(token).then(
      (albumId) => !left && navigate(`/albums/${albumId}`, { replace: true }),
      (failure: unknown) => !left && setError(messageOf(failure)),
    );
    return () => void (left = true);
  }, [token, navigate]);

  if (!error) return <Loading />;
  return (
    <main className="page narrow empty" role="alert">
      <h1>Impossible d'entrer dans l'album</h1>
      <p className="soft">{error}</p>
      <Link href="/" className="button">
        Voir mes albums
      </Link>
    </main>
  );
}
