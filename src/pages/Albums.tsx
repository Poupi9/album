import { LogOut, Plus } from 'lucide-react';
import { Link } from 'wouter';
import type { AlbumSummary } from '../../shared/types.ts';
import { photoUrl, signOut, useAlbums } from '../data.ts';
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
  if (albums.isLoadingError) return <Failure error={albums.error} retry={() => void albums.refetch()} />;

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
        <div className="page-title">
          <h1>Mes albums</h1>
          <button
            className="icon-button"
            aria-label="Se déconnecter"
            title="Se déconnecter"
            onClick={() => void signOut()}
          >
            <LogOut size={20} />
          </button>
        </div>
        {albums.data.length > 0 && actions}
      </header>
      {albums.data.length === 0 ? (
        <div className="empty">
          <h2>Commence par un voyage</h2>
          <p className="soft">
            Crée un album, invite ceux qui étaient là, et chacun y dépose ses photos.
          </p>
          <p className="soft">
            Tu as reçu une invitation ? Ouvre le lien du message : il te mène directement dans l'album.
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
