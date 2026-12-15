import { useMemo } from "react";
import type { CSSProperties } from "react";
import { api } from "../lib/api";
import { formatDuration } from "../lib/format";
import { useFavorites } from "../store/favorites";
import { usePlayer } from "../store/player";
import {
  CollapseIcon,
  ExpandIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  VolumeIcon,
  VolumeMuteIcon,
} from "./Icons";
import { ThemeToggle } from "./ThemeToggle";
import { QueuePanel } from "./QueuePanel";
import { ExpandedPlayer } from "./ExpandedPlayer";

export function NowPlayingBar(): React.ReactElement | null {
  const track = usePlayer((state) => state.queue[state.index] ?? null);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const positionMs = usePlayer((state) => state.positionMs);
  const durationMs = usePlayer((state) => state.durationMs);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const queueOpen = usePlayer((state) => state.queueOpen);
  const expanded = usePlayer((state) => state.expanded);

  const favorite = useFavorites((state) => (track ? (state.map[track.id] ?? track.favorite) : false));
  const toggleFavorite = useFavorites((state) => state.toggle);

  const duration = durationMs || track?.durationMs || 0;
  const pct = duration > 0 ? Math.min(100, (positionMs / duration) * 100) : 0;
  const volumePct = Math.round((muted ? 0 : volume) * 100);

  const seekStyle = useMemo<CSSProperties>(
    () => ({ ["--pct" as string]: `${pct}%` }) as CSSProperties,
    [pct],
  );
  const volumeStyle = useMemo<CSSProperties>(
    () => ({ ["--pct" as string]: `${volumePct}%` }) as CSSProperties,
    [volumePct],
  );

  if (!track) return null;

  const player = usePlayer.getState();

  return (
    <>
      <footer className="playerbar" role="region" aria-label="Pemutar musik">
        <div className="pb-left">
          <button
            type="button"
            className="pb-cover"
            onClick={() => player.toggleExpanded()}
            title="Perbesar pemutar"
            aria-label="Perbesar pemutar"
          >
            {track.hasCover ? (
              <img src={api.trackCoverUrl(track.id, track.updatedAt)} alt="" width={56} height={56} />
            ) : (
              <span aria-hidden="true">♪</span>
            )}
          </button>
          <div className="pb-meta">
            <div className="pb-title" title={track.title}>
              {track.title}
            </div>
            <div className="pb-artist" title={track.artist ?? "Unknown Artist"}>
              {track.artist ?? "Unknown Artist"}
            </div>
          </div>
          <button
            type="button"
            className={`pb-icon pb-fav${favorite ? " is-on" : ""}`}
            onClick={() => void toggleFavorite(track)}
            title={favorite ? "Hapus dari favorit" : "Simpan ke favorit"}
            aria-pressed={favorite}
            aria-label={favorite ? "Hapus dari favorit" : "Simpan ke favorit"}
          >
            {favorite ? <HeartIcon size={18} strokeWidth={2.2} /> : <PlusIcon size={19} />}
          </button>
        </div>

        <div className="pb-center">
          <div className="pb-controls">
            <button
              type="button"
              className={`pb-icon${shuffle ? " is-on" : ""}`}
              onClick={() => player.toggleShuffle()}
              title={shuffle ? "Shuffle aktif" : "Shuffle"}
              aria-pressed={shuffle}
              aria-label="Shuffle"
            >
              <ShuffleIcon size={17} />
            </button>
            <button type="button" className="pb-icon" onClick={() => player.prev()} title="Sebelumnya" aria-label="Sebelumnya">
              <PrevIcon size={19} />
            </button>
            <button
              type="button"
              className="pb-play"
              onClick={() => player.togglePlay()}
              title={isPlaying ? "Jeda (space)" : "Putar (space)"}
              aria-label={isPlaying ? "Jeda" : "Putar"}
            >
              {isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
            </button>
            <button type="button" className="pb-icon" onClick={() => player.next()} title="Berikutnya" aria-label="Berikutnya">
              <NextIcon size={19} />
            </button>
            <button
              type="button"
              className={`pb-icon${repeat !== "off" ? " is-on" : ""}`}
              onClick={() => player.cycleRepeat()}
              title={repeat === "off" ? "Repeat mati" : repeat === "all" ? "Repeat semua" : "Repeat satu lagu"}
              aria-label="Repeat"
            >
              {repeat === "one" ? <RepeatOneIcon size={17} /> : <RepeatIcon size={17} />}
            </button>
          </div>

          <div className="pb-timeline">
            <span className="pb-time">{formatDuration(positionMs)}</span>
            <input
              className="pb-range"
              style={seekStyle}
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={250}
              value={Math.min(positionMs, duration || 1)}
              onChange={(event) => player.seek(Number(event.target.value))}
              aria-label="Posisi lagu"
            />
            <span className="pb-time">{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="pb-right">
          <button
            type="button"
            className={`pb-icon${queueOpen ? " is-on" : ""}`}
            onClick={() => player.toggleQueuePanel()}
            title="Antrean lagu"
            aria-pressed={queueOpen}
            aria-label="Antrean lagu"
          >
            <QueueIcon size={18} />
          </button>
          <div className="pb-volume">
            <button
              type="button"
              className="pb-icon"
              onClick={() => player.toggleMute()}
              title={muted ? "Bunyikan" : "Bisukan (m)"}
              aria-label={muted ? "Bunyikan" : "Bisukan"}
            >
              {muted || volume === 0 ? <VolumeMuteIcon size={18} /> : <VolumeIcon size={18} />}
            </button>
            <input
              className="pb-range pb-range-volume"
              style={volumeStyle}
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(event) => player.setVolume(Number(event.target.value))}
              aria-label="Volume"
            />
          </div>
          <button
            type="button"
            className="pb-icon pb-expand"
            onClick={() => player.toggleExpanded()}
            title={expanded ? "Kecilkan" : "Perbesar"}
            aria-label="Perbesar pemutar"
          >
            {expanded ? <CollapseIcon size={17} /> : <ExpandIcon size={17} />}
          </button>
          <ThemeToggle compact />
        </div>
      </footer>

      {queueOpen ? <QueuePanel /> : null}
      {expanded ? <ExpandedPlayer /> : null}
    </>
  );
}
