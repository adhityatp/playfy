import { useEffect } from "react";
import type { Track } from "../../../shared/types";
import { api } from "../lib/api";
import { formatDuration } from "../lib/format";
import { useFavorites } from "../store/favorites";
import { usePlayer } from "../store/player";
import { DownloadIcon, EditIcon, HeartIcon, PauseIcon, PlayIcon, PlusIcon, TrashIcon, UpIcon, DownIcon, CloseIcon } from "./Icons";

export interface TrackListProps {
  tracks: Track[];
  contextLabel?: string;
  showArtist?: boolean;
  showAlbum?: boolean;
  selectable?: boolean;
  selected?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onEdit?: (track: Track) => void;
  onDelete?: (track: Track) => void;
  onEnqueue?: (track: Track) => void;
  onMoveUp?: (index: number) => void;
  onMoveDown?: (index: number) => void;
  onRemove?: (track: Track) => void;
  emptyLabel?: string;
}

export function TrackList({
  tracks,
  contextLabel = "",
  showArtist = true,
  showAlbum = false,
  selectable = false,
  selected,
  onToggleSelect,
  onEdit,
  onDelete,
  onEnqueue,
  onMoveUp,
  onMoveDown,
  onRemove,
  emptyLabel = "Tidak ada lagu.",
}: TrackListProps): React.ReactElement {
  const currentId = usePlayer((state) => state.queue[state.index]?.id ?? null);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const seedFavorites = useFavorites((state) => state.seed);
  const favMap = useFavorites((state) => state.map);
  const toggleFavorite = useFavorites((state) => state.toggle);

  useEffect(() => {
    if (tracks.length > 0) seedFavorites(tracks);
  }, [tracks, seedFavorites]);

  if (tracks.length === 0) {
    return <div className="card muted">{emptyLabel}</div>;
  }

  return (
    <ul className={`track-list${selectable ? " has-select" : ""}`}>
      {tracks.map((track, index) => {
        const isCurrent = currentId === track.id;
        const favorite = favMap[track.id] ?? track.favorite;
        const isSelected = selected?.has(track.id) ?? false;
        return (
          <li
            key={track.id}
            className={`track-row${isCurrent ? " is-current" : ""}${isSelected ? " is-selected" : ""}`}
            onDoubleClick={() => usePlayer.getState().playNow(tracks, index, contextLabel)}
          >
            {selectable ? (
              <input
                className="track-check"
                type="checkbox"
                checked={isSelected}
                onChange={() => onToggleSelect?.(track.id)}
                aria-label={`Pilih ${track.title}`}
              />
            ) : null}

            <button
              type="button"
              className="track-play"
              onClick={() => {
                if (isCurrent) usePlayer.getState().togglePlay();
                else usePlayer.getState().playNow(tracks, index, contextLabel);
              }}
              aria-label={isCurrent && isPlaying ? "Jeda" : "Putar"}
              title={isCurrent && isPlaying ? "Jeda" : "Putar"}
            >
              {isCurrent && isPlaying ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
            </button>

            <div className="track-cover">
              {track.hasCover ? (
                <img
                  src={api.trackCoverUrl(track.id, track.updatedAt)}
                  alt=""
                  loading="lazy"
                  width={44}
                  height={44}
                />
              ) : (
                <span className="cover-fallback" aria-hidden="true">
                  ♪
                </span>
              )}
            </div>

            <button
              type="button"
              className="track-meta"
              onClick={() => usePlayer.getState().playNow(tracks, index, contextLabel)}
            >
              <span className="track-title">{track.title}</span>
              <span className="track-sub muted small">
                {showArtist ? track.artist ?? "Unknown Artist" : ""}
                {showAlbum && track.album ? ` · ${track.album}` : ""}
                {showArtist && track.year ? ` · ${track.year}` : ""}
              </span>
            </button>

            <span className="chip chip-small track-bitrate">{track.bitrateKbps}k</span>
            <span className="muted small track-duration">{formatDuration(track.durationMs)}</span>

            <div className="track-actions">
              <button
                type="button"
                className={`icon-btn${favorite ? " is-on" : ""}`}
                onClick={() => void toggleFavorite(track)}
                title={favorite ? "Hapus dari favorit" : "Favorit"}
                aria-label={favorite ? "Hapus dari favorit" : "Favorit"}
              >
                <HeartIcon size={15} />
              </button>
              {onMoveUp || onMoveDown ? (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={index === 0}
                    onClick={() => onMoveUp?.(index)}
                    title="Naikkan"
                    aria-label="Naikkan"
                  >
                    <UpIcon size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={index === tracks.length - 1}
                    onClick={() => onMoveDown?.(index)}
                    title="Turunkan"
                    aria-label="Turunkan"
                  >
                    <DownIcon size={15} />
                  </button>
                </>
              ) : null}
              {onRemove ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onRemove(track)}
                  title="Keluarkan dari grup"
                  aria-label="Keluarkan dari grup"
                >
                  <CloseIcon size={15} />
                </button>
              ) : null}
              {onEnqueue ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onEnqueue(track)}
                  title="Tambah ke antrean"
                  aria-label="Tambah ke antrean"
                >
                  <PlusIcon size={15} />
                </button>
              ) : null}
              <a
                className="icon-btn"
                href={api.trackDownloadUrl(track.id)}
                title="Unduh MP3"
                aria-label="Unduh MP3"
                download
              >
                <DownloadIcon size={15} />
              </a>
              {onEdit ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onEdit(track)}
                  title="Edit metadata"
                  aria-label="Edit metadata"
                >
                  <EditIcon size={15} />
                </button>
              ) : null}
              {onDelete ? (
                <button
                  type="button"
                  className="icon-btn icon-danger"
                  onClick={() => onDelete(track)}
                  title="Hapus lagu"
                  aria-label="Hapus lagu"
                >
                  <TrashIcon size={15} />
                </button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
