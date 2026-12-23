import { LogOut, Plus } from 'lucide-react';
import { Link } from 'wouter';
import type { AlbumSummary } from '../../shared/types.ts';
import { api } from '../api.ts';
import { photoUrl, resetSession, useAlbums } from '../data.ts';
import { count, formatDateRange } from '../format.ts';
import { Failure, Loading } from '../ui/controls.tsx';

function AlbumCard({ album }: { album: AlbumSummary }) {
  const remaining = album.photoCount - album.seenCount;
  return (
    <li data-theme={album.theme}>
      <Link href={`/albums/${album.id}`} className="album-card">
        <div className="album-cover">
          {album.coverKey && <img src={photoUrl(album.coverKey)} alt="" />}
        </div>
        <div>
          <h2>{album.title}</h2>
          <p className="soft small">
            {[formatDateRange(album.startDate, album.endDate), count(album.photoCount, 'photo')]
              .filter(Boolean)
              .join(', ')}
          </p>
          {remaining > 0 && <p className="todo small">{count(remaining, 'photo')} à trier</p>}
        </div>
      </Link>
    </li>
  );
}

export function Albums() {
  const albums = useAlbums();
  if (albums.isPending) return <Loading />;
  if (albums.isError) return <Failure error={albums.error} retry={() => void albums.refetch()} />;

  const actions = (
    <div className="row">
      <Link href="/nouvel-album" className="button primary">
        <Plus size={18} /> Nouvel album
      </Link>
      <Link href="/rejoindre" className="button">
        Rejoindre un album
      </Link>
    </div>
  );

  return (
    <main className="page">
      <header className="page-head">
        <h1>Mes albums</h1>
        <div className="row">
          {albums.data.length > 0 && actions}
          <button
            className="icon-button"
            aria-label="Se déconnecter"
            title="Se déconnecter"
            onClick={() => void api.post('/auth/logout').finally(resetSession)}
          >
            <LogOut size={20} />
          </button>
        </div>
      </header>
      {albums.data.length === 0 ? (
        <div className="empty">
          <h2>Commence par un voyage</h2>
          <p className="soft">
            Crée un album, invite ceux qui étaient là, et chacun y dépose ses photos.
          </p>
          {actions}
        </div>
      ) : (
        <ul className="albums">
          {albums.data.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </ul>
      )}
    </main>
  );
}
