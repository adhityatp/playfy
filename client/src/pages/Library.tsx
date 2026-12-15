import { useCallback, useEffect, useMemo, useState } from "react";
import type { Artist, Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { usePlayer } from "../store/player";
import { useToasts } from "../store/toast";
import { useFavorites } from "../store/favorites";
import { TrackList } from "../components/TrackList";
import { TrackEditModal } from "../components/TrackEditModal";
import { GroupPicker } from "../components/GroupPicker";
import { PlayIcon, SearchIcon, ShuffleIcon } from "../components/Icons";

const PAGE_SIZE = 50;
type SortKey = "added" | "title" | "artist" | "played";

export function Library({ authenticated }: { authenticated: boolean }): React.ReactElement {
  const [items, setItems] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("added");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [artistKey, setArtistKey] = useState("");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Track | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pushToast = useToasts((state) => state.push);
  const seedFavorites = useFavorites((state) => state.seed);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(0);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    api
      .artists("name")
      .then((data) => setArtists(data.items))
      .catch(() => setArtists([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.tracks({
        q: debounced || undefined,
        sort,
        artist: artistKey || undefined,
        favorite: favoriteOnly || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      setItems(data.items);
      setTotal(data.total);
      seedFavorites(data.items);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat library.");
    } finally {
      setLoading(false);
    }
  }, [debounced, sort, artistKey, favoriteOnly, page, seedFavorites]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedTracks = useMemo(
    () => items.filter((track) => selection.has(track.id)),
    [items, selection],
  );

  function toggleSelect(id: string): void {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll(): void {
    setSelection((prev) => {
      if (prev.size === items.length) return new Set();
      return new Set(items.map((track) => track.id));
    });
  }

  function playAll(shuffle = false): void {
    if (items.length === 0) return;
    if (shuffle) {
      usePlayer.setState({ shuffle: true });
      const start = Math.floor(Math.random() * items.length);
      usePlayer.getState().playNow(items, start, "Library · shuffle");
      return;
    }
    usePlayer.getState().playNow(items, 0, "Library");
  }

  async function favoriteSelected(): Promise<void> {
    const track = selectedTracks[0];
    if (!track) return;
    for (const item of selectedTracks) {
      await useFavorites.getState().toggle(item);
    }
    pushToast(`${selectedTracks.length} lagu ditandai favorit.`, "success");
    void track;
  }

  async function deleteSelected(): Promise<void> {
    if (!authenticated) {
      pushToast("Login admin dulu untuk menghapus lagu.", "error");
      return;
    }
    if (!window.confirm(`Hapus ${selection.size} lagu dari library? File MP3 ikut dihapus.`)) return;
    let deleted = 0;
    for (const id of selection) {
      try {
        await api.deleteTrack(id);
        deleted += 1;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Gagal menghapus.", "error");
        break;
      }
    }
    setSelection(new Set());
    await load();
    pushToast(`${deleted} lagu dihapus.`, "success");
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE + items.length);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Library</p>
          <h1>Semua lagu</h1>
          <p className="muted">
            {total > 0
              ? `${total} lagu tersimpan · MP3 permanen di server.`
              : "Belum ada lagu. Buka halaman Admin dan tempel link YouTube."}
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={() => playAll()} disabled={items.length === 0}>
            <PlayIcon size={15} /> Putar semua
          </button>
          <button type="button" className="btn" onClick={() => playAll(true)} disabled={items.length === 0}>
            <ShuffleIcon size={15} /> Shuffle
          </button>
        </div>
      </header>

      <section className="toolbar card">
        <label className="field field-inline grow search-field">
          <span>Cari</span>
          <span className="search-input">
            <SearchIcon size={16} />
            <input
              className="input"
              type="search"
              placeholder="judul, artis, album…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
        </label>
        <label className="field field-inline">
          <span>Artis</span>
          <select
            className="input select"
            value={artistKey}
            onChange={(event) => {
              setArtistKey(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Semua artis</option>
            {artists.map((artist) => (
              <option key={artist.key} value={artist.key}>
                {artist.name} ({artist.trackCount})
              </option>
            ))}
          </select>
        </label>
        <label className="field field-inline">
          <span>Urutkan</span>
          <select
            className="input select"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as SortKey);
              setPage(0);
            }}
          >
            <option value="added">Terbaru</option>
            <option value="title">Judul</option>
            <option value="artist">Artis</option>
            <option value="played">Sering diputar</option>
          </select>
        </label>
        <button
          type="button"
          className={`btn${favoriteOnly ? " btn-primary" : ""}`}
          onClick={() => {
            setFavoriteOnly((value) => !value);
            setPage(0);
          }}
          aria-pressed={favoriteOnly}
        >
          ♥ Favorit
        </button>
      </section>

      {error ? <div className="banner banner-error">{error}</div> : null}

      {selection.size > 0 ? (
        <div className="selection-bar">
          <span>
            <strong>{selection.size}</strong> dipilih
          </span>
          <button type="button" className="btn btn-xs" onClick={toggleSelectAll}>
            {selection.size === items.length ? "Batal pilih" : "Pilih semua"}
          </button>
          <button type="button" className="btn btn-xs" onClick={() => playAll()}>
            <PlayIcon size={13} /> Putar
          </button>
          <button type="button" className="btn btn-xs" onClick={() => setPickerOpen(true)}>
            + Grup
          </button>
          <button type="button" className="btn btn-xs" onClick={() => void favoriteSelected()}>
            ♥ Favorit
          </button>
          {authenticated ? (
            <button type="button" className="btn btn-xs btn-danger" onClick={() => void deleteSelected()}>
              Hapus
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSelection(new Set())}>
            Bersihkan
          </button>
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="card muted">Memuat lagu…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <h2>{debounced ? "Tidak ada hasil" : "Library kosong"}</h2>
          <p className="muted">
            {debounced
              ? `Tidak ada lagu yang cocok dengan "${debounced}".`
              : "Tambahkan lagu lewat halaman Admin — konversi otomatis ke MP3 320k."}
          </p>
        </div>
      ) : (
        <>
          <section className="track-box">
            <div className="track-box-head">
              {!authenticated ? null : (
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={selection.size > 0 && selection.size === items.length}
                    onChange={toggleSelectAll}
                  />
                  Pilih semua di halaman ini
                </label>
              )}
              <span className="muted small">
                {from}–{to} dari {total}
              </span>
            </div>
            <TrackList
              tracks={items}
              contextLabel={favoriteOnly ? "Favorit" : "Library"}
              selectable={authenticated}
              selected={selection}
              onToggleSelect={toggleSelect}
              onEdit={authenticated ? (track) => setEditing(track) : undefined}
              onDelete={
                authenticated
                  ? async (track) => {
                      if (!window.confirm(`Hapus "${track.title}"? File MP3 ikut dihapus.`)) return;
                      try {
                        await api.deleteTrack(track.id);
                        pushToast("Lagu dihapus.", "success");
                        await load();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : "Gagal menghapus.", "error");
                      }
                    }
                  : undefined
              }
              onEnqueue={(track) => {
                usePlayer.getState().enqueue(track);
                pushToast(`"${track.title}" masuk antrean.`, "info");
              }}
            />
          </section>

          {totalPages > 1 ? (
            <nav className="pagination" aria-label="Halaman library">
              <button type="button" className="btn btn-xs" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                ← Sebelumnya
              </button>
              <span className="muted small">
                Halaman {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-xs"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya →
              </button>
            </nav>
          ) : null}
        </>
      )}

      {editing ? (
        <TrackEditModal
          track={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void load();
          }}
        />
      ) : null}

      {pickerOpen ? (
        <GroupPicker
          trackIds={[...selection]}
          onClose={() => setPickerOpen(false)}
          onDone={() => setSelection(new Set())}
        />
      ) : null}
    </div>
  );
}
