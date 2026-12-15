import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { ArtistDetail as ArtistDetailType } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { formatDuration } from "../lib/format";
import { TrackList } from "../components/TrackList";
import { usePlayer } from "../store/player";
import { ArrowLeftIcon, MusicIcon, PlayIcon, ShuffleIcon } from "../components/Icons";

export function ArtistDetail(): React.ReactElement {
  const { key = "" } = useParams();
  const [artist, setArtist] = useState<ArtistDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .artist(key)
      .then((data) => {
        if (!cancelled) {
          setArtist(data);
          setError(null);
        }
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
  }, [key]);

  if (loading) return <div className="page"><div className="card muted">Memuat artis…</div></div>;
  if (error || !artist) {
    return (
      <div className="page">
        <Link to="/artists" className="back-link">
          <ArrowLeftIcon size={15} /> Semua artis
        </Link>
        <div className="banner banner-error">{error ?? "Artis tidak ditemukan."}</div>
      </div>
    );
  }

  function play(shuffle = false): void {
    if (!artist) return;
    const tracks = artist.tracks;
    if (shuffle) {
      usePlayer.setState({ shuffle: true });
      usePlayer.getState().playNow(tracks, Math.floor(Math.random() * Math.max(1, tracks.length)), `${artist.name} · shuffle`);
      return;
    }
    usePlayer.setState({ shuffle: false });
    usePlayer.getState().playNow(tracks, 0, artist.name);
  }

  return (
    <div className="page">
      <Link to="/artists" className="back-link">
        <ArrowLeftIcon size={15} /> Semua artis
      </Link>

      <header className="hero">
        <div className="hero-cover">
          {artist.coverTrackId ? (
            <img src={api.trackCoverUrl(artist.coverTrackId)} alt="" />
          ) : (
            <span aria-hidden="true"><MusicIcon size={40} /></span>
          )}
        </div>
        <div className="hero-meta">
          <p className="eyebrow">Artis</p>
          <h1>{artist.name}</h1>
          <p className="muted">
            {artist.trackCount} lagu · {formatDuration(artist.totalDurationMs)}
          </p>
          <div className="head-actions">
            <button type="button" className="btn btn-primary" onClick={() => play()} disabled={artist.tracks.length === 0}>
              <PlayIcon size={15} /> Putar semua
            </button>
            <button type="button" className="btn" onClick={() => play(true)} disabled={artist.tracks.length === 0}>
              <ShuffleIcon size={15} /> Shuffle
            </button>
          </div>
        </div>
      </header>

      <section className="track-box">
        <div className="track-box-head">
          <strong>Lagu</strong>
          <span className="muted small">{artist.tracks.length} ditampilkan</span>
        </div>
        <TrackList tracks={artist.tracks} contextLabel={artist.name} onEnqueue={(track) => usePlayer.getState().enqueue(track)} />
      </section>
    </div>
  );
}
