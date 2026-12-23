import { ArrowLeft, Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';
import type { AlbumDetail } from '../../shared/types.ts';
import { api } from '../api.ts';
import { queryClient } from '../data.ts';
import { inviteMessage } from '../invite.ts';
import { Field, Form, ThemeField } from '../ui/controls.tsx';

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copié');
  } catch {
    toast.error('La copie a échoué. Sélectionne le texte à la main.');
  }
}

const Back = () => (
  <Link href="/" className="button plain" style={{ justifySelf: 'start', marginLeft: -16 }}>
    <ArrowLeft size={18} /> Mes albums
  </Link>
);

export function NewAlbum() {
  // Le mot de passe n'est connu qu'ici : ensuite le site n'en garde qu'un hachage.
  const [created, setCreated] = useState<{ album: AlbumDetail; password: string } | null>(null);

  if (created) {
    const message = inviteMessage({
      title: created.album.title,
      code: created.album.inviteCode,
      password: created.password,
      origin: location.origin,
    });
    return (
      <main className="page narrow stack" data-theme={created.album.theme}>
        <h1>L'album est prêt</h1>
        <p>
          Envoie ce message à ceux qui étaient du voyage. Garde-le : le mot de passe ne sera plus
          affiché.
        </p>
        <pre className="invite">{message}</pre>
        <div className="row">
          <button className="button primary" onClick={() => void copyText(message)}>
            <Copy size={18} /> Copier le message
          </button>
          <Link href={`/albums/${created.album.id}`} className="button">
            Ajouter des photos
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page narrow stack">
      <Back />
      <h1>Nouvel album</h1>
      <Form
        submit="Créer l'album"
        action={async ({ title, startDate, endDate, theme, password }) => {
          const { album } = await api.post<{ album: AlbumDetail }>('/albums', {
            title,
            theme,
            password,
            startDate: startDate || null,
            endDate: endDate || null,
          });
          await queryClient.invalidateQueries({ queryKey: ['albums'] });
          setCreated({ album, password: password! });
        }}
      >
        <Field label="Titre" name="title" placeholder="Dolomites" maxLength={120} required autoFocus />
        <div className="field-row">
          <Field label="Du" name="startDate" type="date" />
          <Field label="Au" name="endDate" type="date" />
        </div>
        <ThemeField defaultValue="montagne" />
        <Field
          label="Mot de passe de l'album"
          name="password"
          minLength={4}
          autoComplete="off"
          autoCapitalize="none"
          hint="Un mot simple à retenir, que tu donneras aux autres."
          required
        />
      </Form>
    </main>
  );
}

export function Join({ code = '' }: { code?: string }) {
  const [, navigate] = useLocation();
  return (
    <main className="page narrow stack">
      <Back />
      <h1>Rejoindre un album</h1>
      <Form
        submit="Rejoindre"
        action={async (values) => {
          const { albumId } = await api.post<{ albumId: string }>('/albums/join', values);
          await queryClient.invalidateQueries({ queryKey: ['albums'] });
          navigate(`/albums/${albumId}`, { replace: true });
        }}
      >
        <Field
          label="Code d'invitation"
          name="code"
          defaultValue={code}
          autoComplete="off"
          autoCapitalize="characters"
          required
          autoFocus={!code}
        />
        <Field
          label="Mot de passe de l'album"
          name="password"
          autoComplete="off"
          autoCapitalize="none"
          required
          autoFocus={Boolean(code)}
        />
      </Form>
    </main>
  );
}
