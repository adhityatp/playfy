import { useCallback, useEffect, useState } from "react";
import type { Artist } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";
import { Link } from "react-router-dom";
import { RefreshIcon } from "./Icons";

export function ArtistManager({ onChanged }: { onChanged?: () => void }): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [merges, setMerges] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.artists("name");
      setArtists(data.items);
      setDrafts(Object.fromEntries(data.items.map((artist) => [artist.key, artist.name])));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat artis.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function rename(artist: Artist): Promise<void> {
    const next = (drafts[artist.key] ?? "").trim();
    if (!next || next === artist.name) return;
    setBusyKey(artist.key);
    try {
      const result = await api.renameArtist(artist.key, next);
      pushToast(`${result.updatedTracks} lagu dipindah ke "${next}".`, "success");
      await load();
      onChanged?.();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal rename artis.", "error");
    } finally {
      setBusyKey(null);
    }
  }

  async function merge(artist: Artist): Promise<void> {
    const target = merges[artist.key];
    if (!target) return;
    const targetArtist = artists.find((item) => item.key === target);
    if (!targetArtist) return;
    if (!window.confirm(`Gabungkan "${artist.name}" (${artist.trackCount} lagu) ke "${targetArtist.name}"?`)) return;
    setBusyKey(artist.key);
    try {
      const result = await api.mergeArtist(artist.key, target);
      pushToast(`${result.updatedTracks} lagu digabung ke "${targetArtist.name}".`, "success");
      await load();
      onChanged?.();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal merge artis.", "error");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="card">
      <div className="card-head card-head-row">
        <div>
          <h2>Kelola artis</h2>
          <p className="muted small">Rename memindahkan semua lagu ke key baru; merge menggabungkan dua artis.</p>
        </div>
        <button type="button" className="btn btn-xs" onClick={() => void load()}>
          <RefreshIcon size={14} /> Refresh
        </button>
      </div>

      {error ? <div className="banner banner-error">{error}</div> : null}
      {loading ? (
        <p className="muted">Memuat artis…</p>
      ) : artists.length === 0 ? (
        <p className="muted">Belum ada artis.</p>
      ) : (
        <ul className="artist-admin-list">
          {artists.map((artist) => (
            <li key={artist.key} className="artist-admin-row">
              <div className="artist-admin-id">
                <Link to={`/artists/${encodeURIComponent(artist.key)}`} className="artist-admin-name">
                  {artist.name}
                </Link>
                <span className="muted small">
                  {artist.trackCount} lagu · key: <code>{artist.key}</code>
                </span>
              </div>
              <div className="artist-admin-controls">
                <input
                  className="input input-sm"
                  value={drafts[artist.key] ?? ""}
                  maxLength={120}
                  onChange={(event) => setDrafts({ ...drafts, [artist.key]: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void rename(artist);
                  }}
                  aria-label={`Nama baru untuk ${artist.name}`}
                />
                <button
                  type="button"
                  className="btn btn-xs"
                  disabled={busyKey === artist.key || (drafts[artist.key] ?? "").trim() === artist.name}
                  onClick={() => void rename(artist)}
                >
                  Rename
                </button>
                {artists.length > 1 ? (
                  <>
                    <select
                      className="input select input-sm"
                      value={merges[artist.key] ?? ""}
                      onChange={(event) => setMerges({ ...merges, [artist.key]: event.target.value })}
                      aria-label={`Merge ${artist.name} ke`}
                    >
                      <option value="">merge ke…</option>
                      {artists
                        .filter((item) => item.key !== artist.key)
                        .map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-xs btn-danger"
                      disabled={busyKey === artist.key || !merges[artist.key]}
                      onClick={() => void merge(artist)}
                    >
                      Merge
                    </button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
