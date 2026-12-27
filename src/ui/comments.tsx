import { Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { Comment } from '../../shared/types.ts';
import { useCommentActions, useMe } from '../data.ts';
import { count } from '../format.ts';
import { Dialog } from './controls.tsx';

type Target = { photoId: string } | { day: string };

function CommentForm({
  albumId,
  target,
  onSent,
}: {
  albumId: string;
  target: Target;
  onSent?: () => void;
}) {
  const [text, setText] = useState('');
  const { add } = useCommentActions(albumId, target);
  const onPhoto = 'photoId' in target;

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!text.trim() || add.isPending) return;
    // Le texte reste dans le champ tant que le serveur ne l'a pas reçu.
    add.mutate(text, {
      onSuccess: () => {
        setText('');
        onSent?.();
      },
    });
  };

  return (
    <form className="comment-form" onSubmit={send}>
      <textarea
        aria-label={onPhoto ? 'Ton souvenir sur cette photo' : 'Ton souvenir de cette journée'}
        placeholder={onPhoto ? 'Raconte ce moment' : 'Raconte cette journée'}
        value={text}
        maxLength={2000}
        rows={1}
        autoFocus={!onPhoto}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send();
        }}
      />
      <button className="button" disabled={!text.trim() || add.isPending}>
        Envoyer
      </button>
    </form>
  );
}

export function Comments({
  albumId,
  target,
  comments,
  writing = true,
  onSent,
}: {
  albumId: string;
  target: Target;
  comments: Comment[];
  writing?: boolean;
  onSent?: () => void;
}) {
  const me = useMe().data;
  const { remove } = useCommentActions(albumId, target);
  const [removing, setRemoving] = useState<Comment | null>(null);
  return (
    <>
      {comments.length > 0 && (
        <ul className="comments">
          {comments.map((comment) => (
            <li key={comment.id}>
              <p>{comment.text}</p>
              <span className="soft small">
                {comment.userName}
                {comment.photoCount > 1 && `, sur ${count(comment.photoCount, 'photo')}`}
              </span>
              {comment.userId === me?.id && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Supprimer ce souvenir"
                  disabled={remove.isPending}
                  onClick={() => setRemoving(comment)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <Dialog title="Supprimer ce souvenir ?" onClose={() => setRemoving(null)}>
          <p>
            « {removing.text} »
            {removing.photoCount > 1 && ` disparaîtra de ses ${count(removing.photoCount, 'photo')}.`}
          </p>
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => setRemoving(null)}>
              Garder
            </button>
            <button
              type="button"
              className="button danger"
              onClick={() => {
                remove.mutate(removing);
                setRemoving(null);
              }}
            >
              <Trash2 size={18} /> Supprimer
            </button>
          </div>
        </Dialog>
      )}
      {writing && <CommentForm albumId={albumId} target={target} onSent={onSent} />}
    </>
  );
}
