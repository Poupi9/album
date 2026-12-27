import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useAlbum } from '../data.ts';
import { pageTitle } from '../format.ts';
import { Failure, Loading } from '../ui/controls.tsx';
import { UploadStatus } from '../upload/UploadPanel.tsx';
import { Album } from './Album.tsx';
import { Group } from './Group.tsx';
import { Sort } from './Sort.tsx';

const TABS = [
  { page: undefined, label: 'Photos' },
  { page: 'trier', label: 'Trier' },
  { page: 'groupe', label: 'Groupe' },
];

export function AlbumLayout({ id, page }: { id: string; page?: string }) {
  const album = useAlbum(id);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const title = album.data?.title;
  useEffect(() => {
    document.title = pageTitle(title);
    return () => void (document.title = pageTitle());
  }, [title]);
  if (album.isPending) return <Loading />;
  if (album.isLoadingError) return <Failure error={album.error} retry={() => void album.refetch()} />;

  return (
    <div data-theme={album.data.theme}>
      <header className="album-bar">
        <Link href="/" className="icon-button" aria-label="Mes albums">
          <ChevronLeft size={22} />
        </Link>
        <strong className={page ? undefined : 'said-below'}>{album.data.title}</strong>
        <div className="bar-tools" ref={setBar} />
        <nav>
          {TABS.map((tab) => (
            <Link
              key={tab.label}
              href={`/albums/${id}${tab.page ? `/${tab.page}` : ''}`}
              aria-current={tab.page === page ? 'page' : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      {!page && <Album album={album.data} bar={bar} />}
      {page === 'trier' && <Sort album={album.data} />}
      {page === 'groupe' && <Group albumId={id} />}
      <UploadStatus albumId={id} />
    </div>
  );
}
