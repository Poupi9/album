import { ListChecks } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Dialog } from '../ui/controls.tsx';
import { type TodoKind, todosOf } from './todos.ts';

/** Un seul bouton, à côté du titre : ce qui arrive en retard ne décale pas les photos. */
export function TodoButton({
  howMany,
  actions,
}: {
  howMany: Record<TodoKind, number>;
  /** Les boutons de chaque ligne. `close` ferme la fenêtre avant d'agir. */
  actions: (kind: TodoKind, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const todos = todosOf(howMany);
  if (todos.length === 0) return null;
  return (
    <>
      <button className="button" onClick={() => setOpen(true)}>
        <ListChecks size={18} /> À faire <span className="badge numbers">{todos.length}</span>
      </button>
      {open && (
        <Dialog title="À faire" onClose={() => setOpen(false)}>
          <ul className="todos">
            {todos.map(({ kind, text }) => (
              <li key={kind}>
                <p className="numbers">{text}</p>
                <div className="row">{actions(kind, () => setOpen(false))}</div>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  );
}
