import type { ReactNode } from 'react';
import { Redirect, Route, Switch, useLocation } from 'wouter';
import { useMe } from './data.ts';
import { safeNext } from './invite.ts';
import { AlbumLayout } from './pages/AlbumLayout.tsx';
import { Join, NewAlbum } from './pages/AlbumForms.tsx';
import { Albums } from './pages/Albums.tsx';
import { Auth } from './pages/Auth.tsx';
import { Invitation } from './pages/Invitation.tsx';
import { Welcome } from './pages/Welcome.tsx';
import { Failure, Loading } from './ui/controls.tsx';

function SignedIn({ children }: { children: ReactNode }) {
  const me = useMe();
  const [path] = useLocation();
  if (me.data) return children;
  // Une personne invitée n'a en général pas encore de compte.
  const page = /^\/(rejoindre|invitation)\//.test(path) ? '/inscription' : '/connexion';
  return <Redirect to={`${page}?suite=${encodeURIComponent(path)}`} replace />;
}

export function App() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isLoadingError) return <Failure error={me.error} retry={() => void me.refetch()} />;
  const next = safeNext(new URLSearchParams(location.search).get('suite'));

  return (
    <Switch>
      <Route path="/connexion">{me.data ? <Redirect to={next} replace /> : <Auth mode="login" />}</Route>
      <Route path="/inscription">
        {me.data ? <Redirect to={next} replace /> : <Auth mode="signup" />}
      </Route>
      <Route path="/">{me.data ? <Albums /> : <Welcome />}</Route>
      <Route>
        <SignedIn>
          <Switch>
            <Route path="/nouvel-album" component={NewAlbum} />
            <Route path="/invitation/:token">{({ token }) => <Invitation token={token} />}</Route>
            <Route path="/rejoindre/:code?">{({ code }) => <Join code={code} />}</Route>
            <Route path="/albums/:id/:page?">
              {({ id, page }) => <AlbumLayout key={id} id={id} page={page} />}
            </Route>
            <Route>
              <Redirect to="/" replace />
            </Route>
          </Switch>
        </SignedIn>
      </Route>
    </Switch>
  );
}
