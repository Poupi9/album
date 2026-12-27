import { CalendarArrowDown, CalendarDays, CircleCheck, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { formatDay } from '../../shared/days.ts';
import { commentPhotos, messageOf, moveToDay } from '../data.ts';
import { count } from '../format.ts';
import { Dialog, Field, Form } from '../ui/controls.tsx';
import { type Day, DayList } from './DayList.tsx';

/** « Journées » et « Sélectionner » dans la barre de l'album ; les actions en bas, sous le pouce. */
export function SelectBar({
  bar,
  albumId,
  days,
  unplacedCount,
  selected,
  onGoTo,
  onStart,
  onClear,
  onStop,
}: {
  /** L'emplacement réservé dans la barre du haut. */
  bar: HTMLElement | null;
  albumId: string;
  days: Day[];
  unplacedCount: number;
  /** Les photos choisies, dans l'ordre affiché. null : on ne choisit pas. */
  selected: string[] | null;
  /** null : les photos sans date. */
  onGoTo: (day: string | null) => void;
  onStart: () => void;
  onClear: () => void;
  onStop: () => void;
}) {
  const [open, setOpen] = useState<'days' | 'move' | 'comment' | null>(null);
  const close = () => setOpen(null);

  if (!selected) {
    const goTo = (day: string | null) => {
      close();
      onGoTo(day);
    };
    if (!bar) return null;
    return createPortal(
      <>
        <button className="button plain" title="Journées" onClick={() => setOpen('days')}>
          <CalendarDays size={20} /> <span>Journées</span>
        </button>
        <button className="button plain" title="Sélectionner" onClick={onStart}>
          <CircleCheck size={20} /> <span>Sélectionner</span>
        </button>
        {open === 'days' && (
          <Dialog title="Aller à une journée" onClose={close}>
            {unplacedCount > 0 && (
              <button className="button wide" onClick={() => goTo(null)}>
                Voir les {count(unplacedCount, 'photo')} sans date
              </button>
            )}
            <DayList days={days} onPick={goTo} />
          </Dialog>
        )}
      </>,
      bar,
    );
  }

  const howMany = count(selected.length, 'photo');
  const move = async (day: string) => {
    const moved = await moveToDay(albumId, selected, day);
    close();
    onClear();
    if (moved === 0) toast('Ces photos étaient déjà dans cette journée');
    else {
      toast.success(`${count(moved, 'photo rangée', 'photos rangées')} au ${formatDay(day)}`, {
        action: { label: 'Voir', onClick: () => onGoTo(day) },
      });
    }
  };
  const nothing = selected.length === 0;
  return (
    <div className="select-bar" role="toolbar" aria-label="Photos choisies">
      <p className="numbers" role="status">
        {howMany}
      </p>
      <button className="button plain" disabled={nothing} onClick={() => setOpen('move')}>
        <CalendarArrowDown size={18} /> Déplacer
      </button>
      <button className="button plain" disabled={nothing} onClick={() => setOpen('comment')}>
        <MessageCircle size={18} /> Commenter
      </button>
      <button className="button plain" onClick={onStop}>
        Terminé
      </button>
      {open === 'move' && <MoveDialog title={`Déplacer ${howMany}`} days={days} onMove={move} onClose={close} />}
      {open === 'comment' && (
        <Dialog title={`Commenter ${howMany}`} onClose={close}>
          <Form
            submit="Envoyer"
            busyLabel="Envoi…"
            action={async ({ text }) => {
              await commentPhotos(albumId, selected, text ?? '');
              close();
              onClear();
            }}
          >
            <label className="field">
              <span>Ton souvenir</span>
              <textarea name="text" rows={3} maxLength={2000} placeholder="Raconte ce moment" required />
              <small>Il apparaîtra sur chacune des photos choisies.</small>
            </label>
          </Form>
        </Dialog>
      )}
    </div>
  );
}

function MoveDialog({
  title,
  days,
  onMove,
  onClose,
}: {
  title: string;
  days: Day[];
  onMove: (day: string) => Promise<void>;
  onClose: () => void;
}) {
  const [otherDate, setOtherDate] = useState(days.length === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (day: string) => {
    setBusy(true);
    setError(null);
    try {
      await onMove(day);
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      {otherDate ? (
        <Form submit="Déplacer ici" action={({ day }) => onMove(day!)}>
          <Field label="Date" name="day" type="date" min="1900-01-01" max="2099-12-31" required autoFocus />
        </Form>
      ) : (
        <>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <fieldset disabled={busy}>
            <button className="button wide" onClick={() => setOtherDate(true)}>
              Choisir une autre date
            </button>
            <DayList days={days} onPick={(day) => void pick(day)} />
          </fieldset>
        </>
      )}
    </Dialog>
  );
}
