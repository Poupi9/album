import { ImagePlus, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { count } from '../format.ts';
import { Dialog } from '../ui/controls.tsx';
import { uploadQueue } from './uploader.ts';

function PickPhotos({
  albumId,
  primary,
  onPicked,
}: {
  albumId: string;
  primary: boolean;
  onPicked?: () => void;
}) {
  return (
    <label className={`button file-button ${primary ? 'primary' : ''}`}>
      <ImagePlus size={18} />
      {onPicked ? 'Choisir des photos' : 'Ajouter des photos'}
      <input
        type="file"
        multiple
        accept="image/*,.heic,.heif"
        onChange={(event) => {
          void uploadQueue(albumId).add([...(event.target.files ?? [])]);
          // Pour pouvoir choisir deux fois de suite les mêmes fichiers.
          event.target.value = '';
          onPicked?.();
        }}
      />
    </label>
  );
}

const ADVICE_KEY = 'conseil-envoi-vu';

/** Au premier envoi, explique comment garder la date et le lieu des photos. */
export function AddPhotos({ albumId, primary = false }: { albumId: string; primary?: boolean }) {
  const [advised, setAdvised] = useState(() => localStorage.getItem(ADVICE_KEY) !== null);
  const [open, setOpen] = useState(false);
  return (
    <>
      {advised ? (
        <PickPhotos albumId={albumId} primary={primary} />
      ) : (
        <button className={`button ${primary ? 'primary' : ''}`} onClick={() => setOpen(true)}>
          <ImagePlus size={18} /> Ajouter des photos
        </button>
      )}
      {open && (
        <Dialog title="Avant de commencer" onClose={() => setOpen(false)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>
              Prends tes photos dans ta galerie plutôt que dans WhatsApp, qui efface leur date et
              leur lieu.
            </p>
            <p>
              Sur iPhone, touche « Options » dans la fenêtre de choix et laisse la position activée :
              elle servira à former les chapitres de l'album.
            </p>
            <PickPhotos
              albumId={albumId}
              primary
              onPicked={() => {
                localStorage.setItem(ADVICE_KEY, '1');
                setAdvised(true);
                setOpen(false);
              }}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}

async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) =>
      (entry as FileSystemFileEntry).file((file) => resolve([file]), () => resolve([])),
    );
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const files: File[] = [];
  // Le navigateur donne le contenu d'un dossier par paquets de cent.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) =>
      reader.readEntries(resolve, () => resolve([])),
    );
    if (batch.length === 0) return files;
    for (const child of batch) files.push(...(await readEntry(child)));
  }
}

/** Accepte des photos et des dossiers entiers. */
async function droppedFiles(data: DataTransfer): Promise<File[]> {
  // À lire tout de suite : la liste est vidée dès que l'événement est terminé.
  const entries = [...data.items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
  if (entries.length === 0) return [...data.files];
  return (await Promise.all(entries.map(readEntry))).flat();
}

export function DropZone({ albumId }: { albumId: string }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      void droppedFiles(event.dataTransfer!).then((files) => uploadQueue(albumId).add(files));
    };
    addEventListener('dragover', onOver);
    addEventListener('dragleave', onLeave);
    addEventListener('drop', onDrop);
    return () => {
      removeEventListener('dragover', onOver);
      removeEventListener('dragleave', onLeave);
      removeEventListener('drop', onDrop);
    };
  }, [albumId]);
  return over ? <div className="drop-zone">Dépose tes photos ou un dossier</div> : null;
}

export function UploadStatus({ albumId }: { albumId: string }) {
  const queue = uploadQueue(albumId);
  const { total, done, skipped, ignored, failed, active } = useSyncExternalStore(
    queue.subscribe,
    () => queue.state,
  );

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [active]);

  if (total === 0 && ignored === 0) return null;
  const treated = done + skipped + failed.length;

  return (
    <section className="upload-status" aria-label="Envoi des photos">
      {active ? (
        <>
          <p className="numbers">
            Envoi des photos : {treated} sur {total}
          </p>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={treated}>
            <i style={{ transform: `scaleX(${total ? treated / total : 0})` }} />
          </div>
          <p className="soft small">Garde cette page ouverte jusqu'à la fin.</p>
        </>
      ) : (
        <>
          <button className="icon-button" aria-label="Fermer" onClick={() => queue.clear()}>
            <X size={18} />
          </button>
          <div role="status">
            <p>
              {total === 0
                ? 'Aucune photo dans ta sélection.'
                : done === 0
                  ? 'Aucune nouvelle photo.'
                  : `${count(done, 'photo ajoutée', 'photos ajoutées')}.`}
            </p>
            {skipped > 0 && (
              <p className="soft small">{count(skipped, 'photo était déjà là', 'photos étaient déjà là')}.</p>
            )}
            {ignored > 0 && (
              <p className="soft small">
                {count(ignored, 'fichier laissé', 'fichiers laissés')} de côté (vidéo ou document).
              </p>
            )}
          </div>
          {failed.length > 0 && (
            <>
              <details>
                <summary>{count(failed.length, "photo n'est pas partie", 'photos ne sont pas parties')}</summary>
                <ul className="small">
                  {failed.map(({ name, reason }, i) => (
                    <li key={i}>
                      {name} : {reason}
                    </li>
                  ))}
                </ul>
              </details>
              <button className="button" onClick={() => void queue.retryFailed()}>
                Réessayer
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
