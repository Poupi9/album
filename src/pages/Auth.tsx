import { Link, useLocation, useSearchParams } from 'wouter';
import { api } from '../api.ts';
import { signedIn, useInvitation } from '../data.ts';
import { inviteTokenOf, safeNext } from '../invite.ts';
import { Field, Form } from '../ui/controls.tsx';

export function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const [, navigate] = useLocation();
  const [search] = useSearchParams();
  const next = safeNext(search.get('suite'));
  const query = search.size > 0 ? `?${search}` : '';
  const token = inviteTokenOf(next);
  const { data: invitation, error: badLink } = useInvitation(token);
  const invited = token !== null || next.startsWith('/rejoindre/');

  const connect = async (values: Record<string, string>) => {
    await api.post(`/auth/${mode}`, values);
    await signedIn();
    navigate(next, { replace: true });
  };

  return (
    <main className="page narrow centered stack" data-theme={invitation?.theme}>
      <div className="stack" style={{ gap: 8 }}>
        <h1>{mode === 'login' ? 'Connecte-toi' : 'Crée ton compte'}</h1>
        <p className="soft">
          {invitation
            ? `${invitation.from} t'invite dans l'album « ${invitation.title} ». Tu y arriveras juste après.`
            : invited && !badLink
              ? "Un album t'attend. Il te faut d'abord un compte."
            : 'Les photos de vos voyages, réunies au même endroit.'}
        </p>
      </div>
      {badLink && (
        <p className="form-error" role="alert">
          {badLink.message}
        </p>
      )}
      <Form
        key={mode}
        submit={mode === 'login' ? 'Se connecter' : 'Créer mon compte'}
        action={connect}
        after={
          <p className="soft">
            {mode === 'login' ? 'Pas encore de compte ? ' : 'Déjà un compte ? '}
            <Link href={`${mode === 'login' ? '/inscription' : '/connexion'}${query}`}>
              {mode === 'login' ? 'En créer un' : 'Se connecter'}
            </Link>
          </p>
        }
      >
        {mode === 'signup' && (
          <Field label="Prénom" name="name" autoComplete="given-name" maxLength={60} required autoFocus />
        )}
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          autoFocus={mode === 'login'}
        />
        <Field
          label="Mot de passe"
          name="password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          minLength={mode === 'signup' ? 8 : undefined}
          hint={mode === 'signup' && '8 caractères au minimum.'}
          required
        />
      </Form>
    </main>
  );
}
