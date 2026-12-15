import { api } from "../lib/api";
import { formatDuration } from "../lib/format";
import { usePlayer } from "../store/player";
import { CloseIcon, DownIcon, PlayIcon, TrashIcon, UpIcon } from "./Icons";

export function QueuePanel(): React.ReactElement {
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const contextLabel = usePlayer((state) => state.contextLabel);
  const isPlaying = usePlayer((state) => state.isPlaying);

  return (
    <aside className="queue-panel" aria-label="Antrean lagu">
      <header className="queue-head">
        <div>
          <strong>Antrean</strong>
          <span className="muted small">
            {queue.length} lagu{contextLabel ? ` · ${contextLabel}` : ""}
          </span>
        </div>
        <div className="queue-head-actions">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => usePlayer.getState().clearQueue()}
            title="Kosongkan antrean"
          >
            <TrashIcon size={15} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => usePlayer.getState().toggleQueuePanel(false)}
            aria-label="Tutup antrean"
          >
            <CloseIcon size={15} />
          </button>
        </div>
      </header>

      <ol className="queue-list">
        {queue.map((track, i) => (
          <li
            key={track.id}
            className={`queue-row${i === index ? " is-current" : ""}`}
            onClick={() => usePlayer.getState().playNow(queue, i, contextLabel)}
          >
            <span className="queue-index">{i === index && isPlaying ? "▶" : i + 1}</span>
            <div className="queue-cover">
              {track.hasCover ? (
                <img src={api.trackCoverUrl(track.id, track.updatedAt)} alt="" width={36} height={36} />
              ) : (
                <span aria-hidden="true">♪</span>
              )}
            </div>
            <div className="queue-meta">
              <div className="queue-title">{track.title}</div>
              <div className="muted small">{track.artist ?? "Unknown Artist"}</div>
            </div>
            <span className="muted small queue-dur">{formatDuration(track.durationMs)}</span>
            <div className="queue-actions" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="icon-btn"
                disabled={i === 0}
                onClick={() => usePlayer.getState().move(i, i - 1)}
                title="Naikkan"
                aria-label="Naikkan"
              >
                <UpIcon size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={i === queue.length - 1}
                onClick={() => usePlayer.getState().move(i, i + 1)}
                title="Turunkan"
                aria-label="Turunkan"
              >
                <DownIcon size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => usePlayer.getState().removeAt(i)}
                title="Hapus dari antrean"
                aria-label="Hapus dari antrean"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          </li>
        ))}
        {queue.length === 0 ? <li className="queue-empty muted">Antrean kosong.</li> : null}
      </ol>

      <footer className="queue-foot muted small">
        <PlayIcon size={12} /> Klik lagu untuk memutar · urutan bisa diubah
      </footer>
    </aside>
  );
}
