import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Stats, Track } from "../../../shared/types";
import { api } from "../lib/api";
import { formatBytes, formatDuration } from "../lib/format";
import { usePlayer } from "../store/player";
import { TrackList } from "../components/TrackList";
import { useToasts } from "../store/toast";
import { MusicIcon, PlayIcon, SearchIcon } from "../components/Icons";

export function Home(): React.ReactElement {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<Track[]>([]);
  const [error, setError] = useState<string | null>(null);
  const pushToast = useToasts((state) => state.push);

  useEffect(() => {
    let cancelled = false;
    api
      .stats()
      .then((value) => {
        if (!cancelled) setStats(value);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    api
      .recentlyPlayed(8)
      .then((data) => {
        if (!cancelled) setRecent(data.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function playRandom(): Promise<void> {
    try {
      const data = await api.tracks({ sort: "added", limit: 100 });
      if (data.items.length === 0) {
        pushToast("Library masih kosong.", "info");
        return;
      }
      usePlayer.setState({ shuffle: true });
      usePlayer
        .getState()
        .playNow(data.items, Math.floor(Math.random() * data.items.length), "Putar acak");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal memutar.", "error");
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Playfy</p>
          <h1>Musik kamu, di server sendiri</h1>
          <p className="muted">
            Lagu dari YouTube dikonversi ke MP3 permanen, dikelompokkan per artis, dan diputar dari
            browser mana pun di LAN.
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={() => void playRandom()}>
            <PlayIcon size={15} /> Putar acak
          </button>
          <Link to="/search" className="btn">
            <SearchIcon size={15} /> Cari
          </Link>
        </div>
      </header>

      {error ? <div className="banner banner-error">{error}</div> : null}

      <section className="grid-cards">
        <article className="card stat">
          <span className="stat-label">Track</span>
          <strong className="stat-value">{stats ? stats.tracks : "—"}</strong>
          <span className="muted small">
            {stats ? `${formatDuration(stats.totalDurationMs)} total durasi` : "menghitung…"}
          </span>
        </article>
        <article className="card stat">
          <span className="stat-label">Artis</span>
          <strong className="stat-value">{stats ? stats.artists : "—"}</strong>
          <span className="muted small">auto grouping</span>
        </article>
        <article className="card stat">
          <span className="stat-label">Grup manual</span>
          <strong className="stat-value">{stats ? stats.groups : "—"}</strong>
          <span className="muted small">buatan user</span>
        </article>
        <article className="card stat">
          <span className="stat-label">Storage</span>
          <strong className="stat-value">{stats ? formatBytes(stats.diskUsedBytes) : "—"}</strong>
          <span className="muted small">
            {stats ? `${stats.quotaPercent}% dari ${formatBytes(stats.quotaBytes)}` : "menghitung…"}
          </span>
        </article>
      </section>

      <section className="track-box">
        <div className="track-box-head">
          <strong>Baru diputar</strong>
          <Link to="/library" className="muted small">Lihat library →</Link>
        </div>
        {recent.length > 0 ? (
          <TrackList tracks={recent} contextLabel="Baru diputar" onEnqueue={(track) => usePlayer.getState().enqueue(track)} />
        ) : (
          <div className="recent-empty muted">
            <MusicIcon size={22} />
            <span>Belum ada riwayat. Putar lagu dari Library — riwayat muncul di sini.</span>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Status fitur</h2>
          <p className="muted small">P0–P4 selesai · deploy Docker (P5) disiapkan</p>
        </div>
        <ul className="checklist">
          <li className="ok">P0 · fondasi, auth admin + captcha, SQLite FTS5</li>
          <li className="ok">P1 · ingest YouTube → MP3 320k + job progress (SSE)</li>
          <li className="ok">P2 · library, auto grouping artis, search, edit metadata</li>
          <li className="ok">P3 · player Spotify-style: queue, shuffle, repeat, seek, keyboard, Media Session</li>
          <li className="ok">P4 · grup manual, reorder, reconcile orphan, mobile + tema gelap/terang</li>
          <li className="pending">P5 · Docker deploy + backup harian (file siap, aktifkan saat deploy)</li>
        </ul>
        {stats ? (
          <p className="muted small">
            yt-dlp: {stats.versions.ytdlp ?? "tidak ditemukan"} · ffmpeg:{" "}
            {stats.versions.ffmpeg ?? "tidak ditemukan"} · node: {stats.versions.node}
          </p>
        ) : null}
      </section>
    </div>
  );
}
