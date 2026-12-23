import { X } from 'lucide-react';
import {
  Component,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { THEMES, type Theme } from '../../shared/types.ts';
import { messageOf } from '../data.ts';

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: ReactNode } & ComponentProps<'input'>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...input} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

const THEME_NAMES: Record<Theme, string> = {
  montagne: 'Montagne',
  mer: 'Mer',
  ville: 'Ville',
  campagne: 'Campagne',
  neige: 'Neige',
  desert: 'Désert',
};

export function ThemeField({ defaultValue }: { defaultValue: Theme }) {
  return (
    <fieldset className="field">
      <legend>Thème</legend>
      <div className="themes">
        {THEMES.map((theme) => (
          <label key={theme} data-theme={theme}>
            <input type="radio" name="theme" value={theme} defaultChecked={theme === defaultValue} />
            <i />
            {THEME_NAMES[theme]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Formulaire qui envoie ses champs, bloque le bouton pendant l'envoi et montre l'erreur. */
export function Form({
  submit,
  action,
  busyLabel,
  children,
  after,
}: {
  submit: string;
  action: (values: Record<string, string>) => Promise<unknown>;
  busyLabel?: string;
  children: ReactNode;
  after?: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await action(Object.fromEntries([...data].map(([name, value]) => [name, String(value)])));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={onSubmit}>
      {children}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary wide" disabled={busy}>
        {busy ? (busyLabel ?? 'Un instant…') : submit}
      </button>
      {after}
    </form>
  );
}

/** Fenêtre native : Échap, focus et arrière-plan sont gérés par le navigateur. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    // Sinon le navigateur choisit le bouton « Fermer ».
    dialog.querySelector<HTMLElement>('input, textarea')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fermer">
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Loading() {
  // Rien pendant la première demi-seconde : un message qui clignote fait paraître plus lent.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="page soft" role="status">
      {visible ? 'Chargement…' : ''}
    </p>
  );
}

export function Failure({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="page empty" role="alert">
      <h2>Impossible d'afficher cette page</h2>
      <p>{messageOf(error)}</p>
      {retry && (
        <button className="button" onClick={retry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

/** Une erreur d'affichage imprévue montre un message au lieu d'une page blanche. */
export class CrashScreen extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  override render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="page empty" role="alert">
        <h2>Quelque chose s'est mal passé</h2>
        <p>Tes photos sont en sécurité. Recharge la page pour continuer.</p>
        <button className="button" onClick={() => location.reload()}>
          Recharger
        </button>
      </div>
    );
  }
}
