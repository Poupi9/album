import { Link, useLocation, useSearchParams } from 'wouter';
import { api } from '../api.ts';
import { resetSession } from '../data.ts';
import { safeNext } from '../invite.ts';
import { Field, Form } from '../ui/controls.tsx';

export function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const [, navigate] = useLocation();
  const [search] = useSearchParams();
  const next = safeNext(search.get('suite'));
  const query = search.size > 0 ? `?${search}` : '';
  const invited = next.startsWith('/rejoindre/');
  const code = search.get('code') ?? (invited ? next.split('/')[2] : '') ?? '';

  const connect = async (values: Record<string, string>) => {
    await api.post(`/auth/${mode}`, values);
    await resetSession();
    navigate(next, { replace: true });
  };

  return (
    <main className="page narrow centered stack">
      <div className="stack" style={{ gap: 8 }}>
        <h1>{mode === 'login' ? 'Connecte-toi' : 'Crée ton compte'}</h1>
        <p className="soft">
          {invited
            ? "Un album t'attend. Il te faut d'abord un compte."
            : 'Les photos de vos voyages, réunies au même endroit.'}
        </p>
      </div>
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
        {mode === 'signup' && (
          <Field
            label="Code d'invitation"
            name="code"
            defaultValue={code}
            autoComplete="off"
            autoCapitalize="characters"
            hint="Il se trouve dans le message que tu as reçu."
          />
        )}
      </Form>
    </main>
  );
}
