import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Artist } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { formatDuration } from "../lib/format";
import { MusicIcon } from "../components/Icons";

export function Artists(): React.ReactElement {
  const [items, setItems] = useState<Artist[]>([]);
  const [sort, setSort] = useState<"name" | "tracks" | "recent">("name");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .artists(sort)
      .then((data) => {
        if (!cancelled) setItems(data.items);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err instanceof ApiClientError ? err.message : "Gagal memuat artis.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sort]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Artis · auto grouping</p>
          <h1>Artis</h1>
          <p className="muted">
            Setiap lagu otomatis masuk ke artisnya berdasarkan <code>artist_key</code>. Rename dan
            merge dilakukan dari panel admin.
          </p>
        </div>
        <div className="head-actions">
          {(
            [
              ["name", "Nama"],
              ["tracks", "Jumlah lagu"],
              ["recent", "Terbaru"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn btn-xs${sort === value ? " btn-primary" : ""}`}
              onClick={() => setSort(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {error ? <div className="banner banner-error">{error}</div> : null}

      {loading ? (
        <div className="card muted">Memuat artis…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <h2>Belum ada artis</h2>
          <p className="muted">Tambahkan lagu lewat Admin, artis akan muncul otomatis di sini.</p>
        </div>
      ) : (
        <div className="artist-grid">
          {items.map((artist) => (
            <Link key={artist.key} to={`/artists/${encodeURIComponent(artist.key)}`} className="artist-card">
              <div className="artist-cover">
                {artist.coverTrackId ? (
                  <img src={api.trackCoverUrl(artist.coverTrackId)} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true">
                    <MusicIcon size={26} />
                  </span>
                )}
              </div>
              <div className="artist-info">
                <strong>{artist.name}</strong>
                <span className="muted small">
                  {artist.trackCount} lagu · {formatDuration(artist.totalDurationMs)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
