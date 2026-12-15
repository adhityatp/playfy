import { useEffect, useState } from "react";
import type { Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { TrackList } from "../components/TrackList";
import { usePlayer } from "../store/player";
import { SearchIcon } from "../components/Icons";

export function Search(): React.ReactElement {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [items, setItems] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    if (debounced.length === 0) {
      setItems([]);
      setTotal(0);
      setError(null);
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    api
      .tracks({ q: debounced, limit: 100 })
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setTotal(data.total);
        setError(null);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err instanceof ApiClientError ? err.message : "Pencarian gagal.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Cari · FTS5</p>
          <h1>Cari lagu</h1>
          <p className="muted">Pencarian judul, artis, dan album. Hasil muncul setelah 200 ms tanpa mengetik.</p>
        </div>
      </header>

      <label className="search-input search-input-lg card">
        <SearchIcon size={20} />
        <input
          className="input input-plain"
          autoFocus
          type="search"
          placeholder="mis. queen, bohemian, despacito…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {error ? <div className="banner banner-error">{error}</div> : null}

      {debounced.length === 0 ? (
        <div className="card muted">Ketik untuk mulai mencari.</div>
      ) : loading && items.length === 0 ? (
        <div className="card muted">Mencari…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <h2>Tidak ada hasil</h2>
          <p className="muted">Tidak ada lagu yang cocok dengan "{debounced}".</p>
        </div>
      ) : (
        <section className="track-box">
          <div className="track-box-head">
            <strong>{total} hasil</strong>
            <span className="muted small">untuk "{debounced}"</span>
          </div>
          <TrackList tracks={items} contextLabel={`Cari: ${debounced}`} onEnqueue={(track) => usePlayer.getState().enqueue(track)} />
        </section>
      )}
    </div>
  );
}
