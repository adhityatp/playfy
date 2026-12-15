import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { GroupDetail as GroupDetailType, Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";
import { usePlayer } from "../store/player";
import { TrackList } from "../components/TrackList";
import { Modal } from "../components/Modal";
import { ArrowLeftIcon, FolderIcon, PlayIcon, SearchIcon, ShuffleIcon } from "../components/Icons";

export function GroupDetail({ authenticated }: { authenticated: boolean }): React.ReactElement {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const pushToast = useToasts((state) => state.push);
  const [group, setGroup] = useState<GroupDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.group(id);
      setGroup(data);
      setName(data.name);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat grup.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function persistOrder(nextTracks: Track[]): Promise<void> {
    if (!group) return;
    const previous = group.tracks;
    setGroup({ ...group, tracks: nextTracks });
    try {
      await api.reorderGroup(group.id, nextTracks.map((track) => track.id));
    } catch (err) {
      setGroup({ ...group, tracks: previous });
      pushToast(err instanceof Error ? err.message : "Gagal menyimpan urutan.", "error");
    }
  }

  function move(index: number, direction: -1 | 1): void {
    if (!group) return;
    const target = index + direction;
    if (target < 0 || target >= group.tracks.length) return;
    const next = [...group.tracks];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    void persistOrder(next);
  }

  async function remove(track: Track): Promise<void> {
    if (!group) return;
    try {
      await api.removeGroupTrack(group.id, track.id);
      pushToast(`"${track.title}" dikeluarkan dari grup.`, "info");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal mengeluarkan lagu.", "error");
    }
  }

  async function rename(): Promise<void> {
    if (!group || !name.trim() || name.trim() === group.name) return;
    try {
      const updated = await api.updateGroup(group.id, { name: name.trim() });
      setGroup({ ...group, name: updated.name });
      pushToast("Nama grup diperbarui.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal rename grup.", "error");
    }
  }

  async function removeGroup(): Promise<void> {
    if (!group) return;
    if (!window.confirm(`Hapus grup "${group.name}"? Lagu tetap tersimpan di library.`)) return;
    try {
      await api.deleteGroup(group.id);
      pushToast("Grup dihapus.", "success");
      navigate("/groups");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Gagal menghapus grup.", "error");
    }
  }

  if (loading) return <div className="page"><div className="card muted">Memuat grup…</div></div>;
  if (error || !group) {
    return (
      <div className="page">
        <Link to="/groups" className="back-link"><ArrowLeftIcon size={15} /> Semua grup</Link>
        <div className="banner banner-error">{error ?? "Grup tidak ditemukan."}</div>
      </div>
    );
  }

  const tracks = group.tracks;

  return (
    <div className="page">
      <Link to="/groups" className="back-link"><ArrowLeftIcon size={15} /> Semua grup</Link>

      <header className="hero">
        <div className="hero-cover">
          {tracks[0]?.hasCover ? (
            <img src={api.trackCoverUrl(tracks[0].id, tracks[0].updatedAt)} alt="" />
          ) : (
            <span aria-hidden="true"><FolderIcon size={40} /></span>
          )}
        </div>
        <div className="hero-meta">
          <p className="eyebrow">Grup manual</p>
          <h1>{group.name}</h1>
          <p className="muted">
            {tracks.length} lagu{group.description ? ` · ${group.description}` : ""}
          </p>
          <div className="head-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={tracks.length === 0}
              onClick={() => {
                usePlayer.setState({ shuffle: false });
                usePlayer.getState().playNow(tracks, 0, group.name);
              }}
            >
              <PlayIcon size={15} /> Putar semua
            </button>
            <button
              type="button"
              className="btn"
              disabled={tracks.length === 0}
              onClick={() => {
                usePlayer.setState({ shuffle: true });
                usePlayer
                  .getState()
                  .playNow(tracks, Math.floor(Math.random() * Math.max(1, tracks.length)), `${group.name} · shuffle`);
              }}
            >
              <ShuffleIcon size={15} /> Shuffle
            </button>
            {authenticated ? (
              <button type="button" className="btn" onClick={() => setAddOpen(true)}>
                + Tambah lagu
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {authenticated ? (
        <section className="card inline-form">
          <label className="field grow">
            <span>Rename grup</span>
            <input
              className="input"
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void rename();
              }}
            />
          </label>
          <button type="button" className="btn" onClick={() => void rename()} disabled={!name.trim() || name.trim() === group.name}>
            Simpan
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void removeGroup()}>
            Hapus grup
          </button>
        </section>
      ) : null}

      <section className="track-box">
        <div className="track-box-head">
          <strong>Urutan lagu</strong>
          <span className="muted small">Geser pakai tombol ↑ ↓</span>
        </div>
        <TrackList
          tracks={tracks}
          contextLabel={group.name}
          onMoveUp={authenticated ? (index) => move(index, -1) : undefined}
          onMoveDown={authenticated ? (index) => move(index, 1) : undefined}
          onRemove={authenticated ? (track) => void remove(track) : undefined}
          onEnqueue={(track) => usePlayer.getState().enqueue(track)}
          emptyLabel="Grup masih kosong. Tambahkan lagu dari Library atau tombol + Tambah lagu."
        />
      </section>

      {addOpen ? (
        <AddTracksModal
          groupId={group.id}
          existing={tracks}
          onClose={() => setAddOpen(false)}
          onDone={() => {
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

function AddTracksModal({
  groupId,
  existing,
  onClose,
  onDone,
}: {
  groupId: string;
  existing: Track[];
  onClose: () => void;
  onDone: () => void;
}): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [items, setItems] = useState<Track[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existingIds = useMemo(() => new Set(existing.map((track) => track.id)), [existing]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    api
      .tracks({ q: debounced || undefined, sort: "artist", limit: 100 })
      .then((data) => {
        if (!cancelled) setItems(data.items);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  function toggle(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(): Promise<void> {
    if (selected.size === 0) return;
    setBusy(true);
    try {
      const result = await api.addGroupTracks(groupId, [...selected]);
      pushToast(`${result.added} lagu ditambahkan.`, "success");
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah lagu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Tambah lagu ke grup"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy || selected.size === 0}>
            Tambah {selected.size > 0 ? selected.size : ""}
          </button>
        </>
      }
    >
      {error ? <div className="banner banner-error">{error}</div> : null}
      <label className="search-input">
        <SearchIcon size={16} />
        <input
          className="input input-plain"
          type="search"
          placeholder="Cari lagu…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <ul className="picker-list picker-tracks">
        {items.map((track) => {
          const already = existingIds.has(track.id);
          return (
            <li key={track.id}>
              <label className={`picker-track${already ? " is-disabled" : ""}`}>
                <input
                  type="checkbox"
                  checked={already || selected.has(track.id)}
                  disabled={already}
                  onChange={() => toggle(track.id)}
                />
                <span className="picker-track-title">{track.title}</span>
                <span className="muted small">{track.artist ?? "Unknown Artist"}</span>
                {already ? <span className="chip chip-small">sudah ada</span> : null}
              </label>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
