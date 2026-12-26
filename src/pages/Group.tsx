import { Copy, LogOut, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useLocation } from 'wouter';
import type { AlbumDetail, Member, TrashedPhoto } from '../../shared/types.ts';
import {
  deleteAlbum,
  photoUrl,
  signOut,
  updateAlbum,
  useAlbum,
  useMe,
  useTrash,
  useTrashed,
} from '../data.ts';
import { count, formatNumber } from '../format.ts';
import { inviteLink, inviteMessage } from '../invite.ts';
import { Dialog, Field, Form, ThemeField } from '../ui/controls.tsx';
import { copyText } from './AlbumForms.tsx';

const DAY_MS = 86_400_000;
const RETENTION_DAYS = 30;

function Invite({ album, password }: { album: AlbumDetail; password?: string }) {
  const { title, inviteCode: code } = album;
  const message = inviteMessage({ title, code, password, origin: location.origin });
  return (
    <section>
      <h2>Inviter quelqu'un</h2>
      <p className="invite">{inviteLink(code, location.origin)}</p>
      <div className="row">
        <button className="button" onClick={() => void copyText(message)}>
          <Copy size={18} /> Copier l'invitation
        </button>
      </div>
      <p className="soft small">
        {password
          ? "L'invitation contient le nouveau mot de passe de l'album."
          : "Donne aussi le mot de passe de l'album : il n'est pas dans l'invitation, car le site ne peut pas le relire."}
      </p>
    </section>
  );
}

function MemberRow({ member, total, isMe }: { member: Member; total: number; isMe: boolean }) {
  const { name, role, photoCount, seenCount } = member;
  const finished = total > 0 && seenCount >= total;
  return (
    <li>
      <div className="member-line">
        <strong>
          {name}
          {isMe && <span className="soft"> (toi)</span>}
        </strong>
        <span className="soft small numbers">
          {finished ? 'A tout trié' : total > 0 && `${formatNumber(seenCount)} sur ${formatNumber(total)}`}
        </span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label={`Tri de ${name}`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={seenCount}
      >
        <i style={{ transform: `scaleX(${total ? seenCount / total : 0})` }} />
      </div>
      <p className="soft small">
        {photoCount === 0 ? 'Aucune photo envoyée' : count(photoCount, 'photo envoyée', 'photos envoyées')}
        {role === 'creator' && ", a créé l'album"}
      </p>
    </li>
  );
}

function EditAlbum({
  album,
  onClose,
  onPassword,
}: {
  album: AlbumDetail;
  onClose: () => void;
  onPassword: (password: string) => void;
}) {
  return (
    <Dialog title="Modifier l'album" onClose={onClose}>
      <Form
        submit="Enregistrer"
        action={async ({ title, startDate, endDate, theme, password }) => {
          await updateAlbum(album.id, {
            title,
            theme,
            startDate: startDate || null,
            endDate: endDate || null,
            ...(password && { password }),
          });
          if (password) onPassword(password);
          toast.success('Album modifié');
          onClose();
        }}
      >
        <Field label="Titre" name="title" defaultValue={album.title} maxLength={120} required />
        <div className="field-row">
          <Field label="Du" name="startDate" type="date" defaultValue={album.startDate ?? ''} />
          <Field label="Au" name="endDate" type="date" defaultValue={album.endDate ?? ''} />
        </div>
        <ThemeField defaultValue={album.theme} />
        <Field
          label="Nouveau mot de passe"
          name="password"
          minLength={4}
          autoComplete="off"
          autoCapitalize="none"
          hint="Laisse vide pour garder l'actuel. Les personnes déjà dans l'album ne sont pas concernées."
        />
      </Form>
    </Dialog>
  );
}

function DeleteAlbum({ album, onClose }: { album: AlbumDetail; onClose: () => void }) {
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await deleteAlbum(album.id);
      navigate('/', { replace: true });
      toast(`Album « ${album.title} » supprimé`);
    } catch (error) {
      toast.error("L'album n'a pas été supprimé", {
        description: error instanceof Error ? error.message : undefined,
      });
      setBusy(false);
    }
  };
  return (
    <Dialog title={`Supprimer « ${album.title} » ?`} onClose={onClose}>
      <p>
        L'album disparaît tout de suite pour tout le groupe, avec{' '}
        {album.photoCount === 0 ? 'ses souvenirs' : `${count(album.photoCount, 'photo')} et les souvenirs`}.
        Tout est effacé pour de bon au bout de {RETENTION_DAYS} jours.
      </p>
      <div className="dialog-actions">
        <button className="button" onClick={onClose}>
          Garder l'album
        </button>
        <button className="button danger" disabled={busy} onClick={() => void remove()}>
          <Trash2 size={18} /> Supprimer l'album
        </button>
      </div>
    </Dialog>
  );
}

function daysLeft({ deletedAt }: TrashedPhoto): number {
  return Math.max(1, Math.ceil((deletedAt + RETENTION_DAYS * DAY_MS - Date.now()) / DAY_MS));
}

function Trash({ albumId }: { albumId: string }) {
  const { data: photos = [] } = useTrashed(albumId);
  const { restore } = useTrash(albumId);
  if (photos.length === 0) return null;
  return (
    <section>
      <h2>Ta corbeille</h2>
      <p className="soft small">Les photos que tu as supprimées, et celles que tu as envoyées et que quelqu'un a supprimées.</p>
      <ul className="trash">
        {photos.map((photo) => (
          <li key={photo.id}>
            <img src={photoUrl(photo.thumbKey)} alt="" loading="lazy" />
            <span>
              {photo.fileName}
              <small className="soft">
                {photo.duplicate ? 'Doublon' : photo.deletedByName && `Supprimée par ${photo.deletedByName}`}
                {(photo.duplicate || photo.deletedByName) && ', '}
                encore {count(daysLeft(photo), 'jour')}
              </small>
            </span>
            <button className="button" onClick={() => void restore(photo.id)}>
              <RotateCcw size={18} /> Restaurer
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Group({ albumId }: { albumId: string }) {
  // S'abonner ici relit les compteurs à l'ouverture de l'onglet.
  const { data: album } = useAlbum(albumId);
  const { data: me } = useMe();
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null);
  const [newPassword, setNewPassword] = useState<string>();
  if (!album || !me) return null;

  return (
    <main className="page group">
      <section>
        <h1>{count(album.memberCount, 'personne')}</h1>
        <ul className="members">
          {album.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              total={album.photoCount}
              isMe={member.id === me.id}
            />
          ))}
        </ul>
      </section>

      <Invite album={album} password={newPassword} />
      <Trash albumId={albumId} />

      <section>
        <h2>Réglages</h2>
        <div className="row">
          {album.role === 'creator' && (
            <>
              <button className="button" onClick={() => setOpen('edit')}>
                <Pencil size={18} /> Modifier l'album
              </button>
              <button className="button danger" onClick={() => setOpen('delete')}>
                <Trash2 size={18} /> Supprimer l'album
              </button>
            </>
          )}
          <button className="button" onClick={() => void signOut()}>
            <LogOut size={18} /> Se déconnecter
          </button>
        </div>
        <p className="soft small">Tu utilises le compte {me.email}.</p>
      </section>

      {open === 'edit' && (
        <EditAlbum album={album} onClose={() => setOpen(null)} onPassword={setNewPassword} />
      )}
      {open === 'delete' && <DeleteAlbum album={album} onClose={() => setOpen(null)} />}
    </main>
  );
}
