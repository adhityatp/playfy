import { useCallback, useEffect, useMemo, useState } from "react";
import type { Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { formatBytes, formatDate, formatDuration } from "../lib/format";
import { usePlayer } from "../store/player";
import { useToasts } from "../store/toast";
import { TrackEditModal } from "./TrackEditModal";
import { DownloadIcon, EditIcon, PauseIcon, PlayIcon, SearchIcon, TrashIcon } from "./Icons";

type SortKey = "added" | "title" | "artist" | "year" | "duration" | "size" | "plays" | "status";
type SortOrder = "asc" | "desc";

const DEFAULT_ORDER: Record<SortKey, SortOrder> = {
  added: "desc",
  title: "asc",
  artist: "asc",
  year: "desc",
  duration: "desc",
  size: "desc",
  plays: "desc",
  status: "asc",
};

const COLUMNS: Array<{
  key: SortKey | "actions";
  label: string;
  sortable: boolean;
  className?: string;
  align?: "right";
}> = [
  { key: "title", label: "Judul", sortable: true },
  { key: "artist", label: "Artis", sortable: true },
  { key: "year", label: "Tahun", sortable: true, className: "col-sm" },
  { key: "duration", label: "Durasi", sortable: true, align: "right" },
  { key: "size", label: "Ukuran", sortable: true, className: "col-md", align: "right" },
  { key: "plays", label: "Diputar", sortable: true, className: "col-lg", align: "right" },
  { key: "added", label: "Ditambah", sortable: true, className: "col-lg" },
  { key: "status", label: "Status", sortable: true, className: "col-md" },
  { key: "actions", label: "Aksi", sortable: false },
];

export function TrackTable({ onChanged }: { onChanged?: () => void }): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const currentId = usePlayer((state) => state.queue[state.index]?.id ?? null);
  const isPlaying = usePlayer((state) => state.isPlaying);

  const [rows, setRows] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState<SortKey>("added");
  const [order, setOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(25);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<Track | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.tracks({
        q: debounced || undefined,
        sort,
        order,
        limit,
        offset: page * limit,
      });
      setRows(data.items);
      setTotal(data.total);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat daftar lagu.");
    } finally {
      setLoading(false);
    }
  }, [debounced, sort, order, page, limit]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelected(new Set());
  }, [debounced, sort, order, page, limit]);

  function toggleSort(key: SortKey): void {
    if (sort === key) {
      setOrder(order === "asc" ? "desc" : "asc");
    } else {
      setSort(key);
      setOrder(DEFAULT_ORDER[key]);
    }
    setPage(0);
  }

  function toggleSelect(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll(): void {
    setSelected((prev) => (prev.size === rows.length ? new Set() : new Set(rows.map((row) => row.id))));
  }

  const selectedRows = useMemo(() => rows.filter((row) => selected.has(row.id)), [rows, selected]);
  const selectedBytes = useMemo(
    () => selectedRows.reduce((sum, row) => sum + row.sizeBytes, 0),
    [selectedRows],
  );

  async function removeTracks(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    setDeleting(true);
    const deleted: string[] = [];
    try {
      for (const id of ids) {
        await api.deleteTrack(id);
        deleted.push(id);
      }
      usePlayer.getState().removeTracks(deleted);
      pushToast(
        `${deleted.length} lagu dihapus beserta file MP3${deleted.length > 1 ? ", cover, dan peaks" : ", cover, dan peaks"}.`,
        "success",
      );
      setSelected(new Set());
      await load();
      onChanged?.();
    } catch (err) {
      const message =
        err instanceof ApiClientError && err.status === 401
          ? "Sesi admin berakhir — login ulang."
          : err instanceof Error
            ? err.message
            : "Gagal menghapus lagu.";
      pushToast(
        deleted.length > 0 ? `${deleted.length} terhapus, lalu gagal: ${message}` : message,
        "error",
      );
      if (deleted.length > 0) {
        usePlayer.getState().removeTracks(deleted);
        await load();
        onChanged?.();
      }
    } finally {
      setDeleting(false);
    }
  }

  async function onDelete(track: Track): Promise<void> {
    const ok = window.confirm(
      `Hapus "${track.title}" — ${track.artist ?? "Unknown Artist"}?\n\nFile MP3 (${formatBytes(track.sizeBytes)}), cover, dan peaks ikut dihapus permanen.`,
    );
    if (!ok) return;
    await removeTracks([track.id]);
  }

  async function onBulkDelete(): Promise<void> {
    const ok = window.confirm(
      `Hapus ${selected.size} lagu (${formatBytes(selectedBytes)})?\n\nSemua file MP3, cover, dan peaks ikut dihapus permanen. Grup yang memuat lagu ini akan kehilangan lagunya.`,
    );
    if (!ok) return;
    await removeTracks([...selected]);
  }

  const from = total === 0 ? 0 : page * limit + 1;
  const to = Math.min(total, page * limit + rows.length);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <section className="data-panel">
      <div className="data-toolbar">
        <label className="search-input grow">
          <SearchIcon size={16} />
          <input
            className="input input-plain"
            type="search"
            placeholder="Cari judul, artis, album…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="field-inline data-limit">
          <span className="muted small">Baris</span>
          <select
            className="input select input-sm"
            value={limit}
            onChange={(event) => {
              setLimit(Number(event.target.value));
              setPage(0);
            }}
          >
            {[25, 50, 100, 200].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-xs" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>

      {selected.size > 0 ? (
        <div className="selection-bar data-selection">
          <span>
            <strong>{selected.size}</strong> dipilih · {formatBytes(selectedBytes)}
          </span>
          <button type="button" className="btn btn-xs" onClick={toggleSelectAll}>
            {selected.size === rows.length ? "Batal pilih" : "Pilih semua di halaman"}
          </button>
          <button
            type="button"
            className="btn btn-xs btn-danger"
            onClick={() => void onBulkDelete()}
            disabled={deleting}
          >
            <TrashIcon size={13} /> {deleting ? "Menghapus…" : "Hapus terpilih + file"}
          </button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSelected(new Set())} disabled={deleting}>
            Bersihkan
          </button>
        </div>
      ) : null}

      {error ? <div className="banner banner-error">{error}</div> : null}

      <div className={`table-scroll${loading ? " is-loading" : ""}`}>
        <table className="data-table">
          <thead>
            <tr>
              <th className="col-check">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selected.size === rows.length}
                  onChange={toggleSelectAll}
                  aria-label="Pilih semua di halaman ini"
                  disabled={rows.length === 0}
                />
              </th>
              {COLUMNS.map((column) => (
                <th
                  key={column.key}
                  className={[column.className, column.align === "right" ? "col-right" : ""].filter(Boolean).join(" ") || undefined}
                  aria-sort={sort === column.key ? (order === "asc" ? "ascending" : "descending") : undefined}
                >
                  {column.sortable ? (
                    <button type="button" className="th-sort" onClick={() => toggleSort(column.key as SortKey)}>
                      {column.label}
                      <span className={`sort-caret${sort === column.key ? " is-active" : ""}`}>
                        {sort === column.key ? (order === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((track, index) => {
              const isCurrent = currentId === track.id;
              return (
                <tr key={track.id} className={isCurrent ? "is-current" : undefined}>
                  <td className="col-check">
                    <input
                      type="checkbox"
                      checked={selected.has(track.id)}
                      onChange={() => toggleSelect(track.id)}
                      aria-label={`Pilih ${track.title}`}
                    />
                  </td>
                  <td>
                    <div className="data-title">
                      <div className="data-cover">
                        {track.hasCover ? (
                          <img
                            src={api.trackCoverUrl(track.id, track.updatedAt)}
                            alt=""
                            loading="lazy"
                            width={36}
                            height={36}
                          />
                        ) : (
                          <span aria-hidden="true">♪</span>
                        )}
                      </div>
                      <div className="data-title-text">
                        <span className="data-name" title={track.title}>
                          {track.title}
                        </span>
                        <span className="muted small">
                          {track.youtubeId ? `YT · ${track.youtubeId}` : "upload"}
                          {` · ${track.bitrateKbps}k`}
                          {track.album ? ` · ${track.album}` : ""}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="data-artist">{track.artist ?? "Unknown Artist"}</td>
                  <td className="col-sm">{track.year ?? "—"}</td>
                  <td className="data-num col-right">{formatDuration(track.durationMs)}</td>
                  <td className="data-num col-md col-right">{formatBytes(track.sizeBytes)}</td>
                  <td className="data-num col-lg col-right">{track.playCount}</td>
                  <td className="col-lg data-nowrap">{formatDate(track.addedAt)}</td>
                  <td className="col-md">
                    <span className={`status-pill status-${track.status === "ready" ? "ready" : track.status === "missing" ? "error" : "queued"}`}>
                      {track.status}
                    </span>
                  </td>
                  <td>
                    <div className="data-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title={isCurrent && isPlaying ? "Jeda" : "Putar"}
                        aria-label={isCurrent && isPlaying ? "Jeda" : "Putar"}
                        onClick={() => {
                          if (isCurrent) usePlayer.getState().togglePlay();
                          else usePlayer.getState().playNow(rows, index, "Admin · daftar lagu");
                        }}
                      >
                        {isCurrent && isPlaying ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Edit metadata"
                        aria-label="Edit metadata"
                        onClick={() => setEditing(track)}
                      >
                        <EditIcon size={15} />
                      </button>
                      <a
                        className="icon-btn"
                        href={api.trackDownloadUrl(track.id)}
                        download
                        title="Unduh MP3"
                        aria-label="Unduh MP3"
                      >
                        <DownloadIcon size={15} />
                      </a>
                      <button
                        type="button"
                        className="icon-btn icon-danger"
                        title="Hapus lagu + file"
                        aria-label="Hapus lagu + file"
                        onClick={() => void onDelete(track)}
                        disabled={deleting}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !loading ? (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="data-empty muted">
                  {debounced ? `Tidak ada lagu yang cocok dengan "${debounced}".` : "Belum ada lagu di library."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="data-foot">
        <span className="muted small">
          {from}–{to} dari {total} lagu
        </span>
        <div className="data-pager">
          <button type="button" className="btn btn-xs" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            ←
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
            →
          </button>
        </div>
      </div>

      {editing ? (
        <TrackEditModal
          track={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void load();
            onChanged?.();
          }}
        />
      ) : null}
    </section>
  );
}
