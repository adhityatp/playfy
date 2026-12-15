import { api } from "../lib/api";
import { formatDuration } from "../lib/format";
import { useFavorites } from "../store/favorites";
import { usePlayer } from "../store/player";
import {
  CloseIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  PlusIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
} from "./Icons";

export function ExpandedPlayer(): React.ReactElement | null {
  const track = usePlayer((state) => state.queue[state.index] ?? null);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const positionMs = usePlayer((state) => state.positionMs);
  const durationMs = usePlayer((state) => state.durationMs);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const favorite = useFavorites((state) => (track ? (state.map[track.id] ?? track.favorite) : false));
  const toggleFavorite = useFavorites((state) => state.toggle);

  if (!track) return null;
  const duration = durationMs || track.durationMs;
  const pct = duration > 0 ? Math.min(100, (positionMs / duration) * 100) : 0;

  return (
    <div className="expanded-player" role="dialog" aria-modal="true" aria-label="Pemutar penuh">
      <div
        className="xp-backdrop"
        style={
          track.hasCover
            ? { backgroundImage: `url(${api.trackCoverUrl(track.id, track.updatedAt)})` }
            : undefined
        }
      />
      <button
        type="button"
        className="xp-close"
        onClick={() => usePlayer.getState().toggleExpanded(false)}
        aria-label="Tutup pemutar penuh"
      >
        <CloseIcon size={22} />
      </button>

      <div className="xp-body">
        <div className="xp-cover">
          {track.hasCover ? (
            <img src={api.trackCoverUrl(track.id, track.updatedAt)} alt="" />
          ) : (
            <span aria-hidden="true">♪</span>
          )}
        </div>
        <div className="xp-meta">
          <h2>{track.title}</h2>
          <p className="muted">{track.artist ?? "Unknown Artist"}</p>
          <div className="xp-progress">
            <input
              className="pb-range"
              style={{ ["--pct" as string]: `${pct}%` } as React.CSSProperties}
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={250}
              value={Math.min(positionMs, duration || 1)}
              onChange={(event) => usePlayer.getState().seek(Number(event.target.value))}
              aria-label="Posisi lagu"
            />
            <div className="xp-times">
              <span>{formatDuration(positionMs)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>
        </div>

        <div className="xp-controls">
          <button
            type="button"
            className={`pb-icon${shuffle ? " is-on" : ""}`}
            onClick={() => usePlayer.getState().toggleShuffle()}
            aria-label="Shuffle"
          >
            <ShuffleIcon size={20} />
          </button>
          <button type="button" className="pb-icon" onClick={() => usePlayer.getState().prev()} aria-label="Sebelumnya">
            <PrevIcon size={26} />
          </button>
          <button
            type="button"
            className="pb-play xp-play"
            onClick={() => usePlayer.getState().togglePlay()}
            aria-label={isPlaying ? "Jeda" : "Putar"}
          >
            {isPlaying ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
          </button>
          <button type="button" className="pb-icon" onClick={() => usePlayer.getState().next()} aria-label="Berikutnya">
            <NextIcon size={26} />
          </button>
          <button
            type="button"
            className={`pb-icon${repeat !== "off" ? " is-on" : ""}`}
            onClick={() => usePlayer.getState().cycleRepeat()}
            aria-label="Repeat"
          >
            {repeat === "one" ? <RepeatOneIcon size={20} /> : <RepeatIcon size={20} />}
          </button>
          <button
            type="button"
            className={`pb-icon${favorite ? " is-on" : ""}`}
            onClick={() => void toggleFavorite(track)}
            aria-label="Favorit"
          >
            {favorite ? <HeartIcon size={20} /> : <PlusIcon size={20} />}
          </button>
        </div>
      </div>
    </div>
  );
}
