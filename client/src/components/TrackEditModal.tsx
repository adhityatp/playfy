import { useState } from "react";
import type { Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";
import { Modal } from "./Modal";

export interface TrackEditModalProps {
  track: Track;
  onClose: () => void;
  onSaved: (track: Track) => void;
}

export function TrackEditModal({ track, onClose, onSaved }: TrackEditModalProps): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist ?? "");
  const [album, setAlbum] = useState(track.album ?? "");
  const [year, setYear] = useState(track.year ? String(track.year) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.patchTrack(track.id, {
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim() || null,
        year: year.trim() ? Number(year) : null,
      });
      pushToast("Metadata diperbarui.", "success");
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.status === 401
          ? "Login admin dulu untuk mengubah metadata."
          : err instanceof Error
            ? err.message
            : "Gagal menyimpan.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit metadata"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy || !title.trim()}>
            {busy ? "Menyimpan…" : "Simpan"}
          </button>
        </>
      }
    >
      {error ? <div className="banner banner-error">{error}</div> : null}
      <label className="field">
        <span>Judul</span>
        <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
      </label>
      <label className="field">
        <span>Artis</span>
        <input className="input" value={artist} onChange={(event) => setArtist(event.target.value)} maxLength={120} />
      </label>
      <div className="row-inline">
        <label className="field grow">
          <span>Album</span>
          <input className="input" value={album} onChange={(event) => setAlbum(event.target.value)} maxLength={120} />
        </label>
        <label className="field field-inline">
          <span>Tahun</span>
          <input
            className="input"
            value={year}
            inputMode="numeric"
            onChange={(event) => setYear(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
          />
        </label>
      </div>
      <p className="muted small">Rename artis otomatis memindahkan lagu ke grup artis baru.</p>
    </Modal>
  );
}
