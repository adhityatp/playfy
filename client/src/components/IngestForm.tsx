import { useState } from "react";
import { api, ApiClientError } from "../lib/api";
import { MAX_URLS_PER_SUBMIT, BITRATES } from "../../../shared/constants";
import { useToasts } from "../store/toast";

interface IngestFormProps {
  onSubmitted: () => void | Promise<void>;
}

export function IngestForm({ onSubmitted }: IngestFormProps): React.ReactElement {
  const [text, setText] = useState("");
  const [bitrate, setBitrate] = useState<string>("320");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<Array<{ url: string; error: string }>>([]);
  const pushToast = useToasts((state) => state.push);

  const links = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setRejected([]);

    if (links.length === 0) {
      setError("Tempel minimal satu link YouTube.");
      return;
    }
    if (links.length > MAX_URLS_PER_SUBMIT) {
      setError(`Maksimal ${MAX_URLS_PER_SUBMIT} link per submit.`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.ingest(links, bitrate);
      setRejected(result.rejected ?? []);
      if (result.jobs.length > 0) {
        pushToast(`${result.jobs.length} link masuk antrean.`, "success");
        setText("");
      }
      if (result.jobs.length === 0 && result.rejected.length > 0) {
        setError(result.rejected[0].error);
      }
      await onSubmitted();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Gagal mengirim link.";
      setError(message);
      pushToast(message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="card ingest" onSubmit={onSubmit}>
      <header className="card-head">
        <h2>Ingest YouTube</h2>
        <p className="muted">
          Tempel 1–{MAX_URLS_PER_SUBMIT} link (satu per baris). Konversi berjalan di background;
          lagu otomatis masuk library setelah selesai.
        </p>
      </header>

      <label className="field">
        <span>Link YouTube</span>
        <textarea
          className="input textarea"
          rows={4}
          spellCheck={false}
          placeholder={"https://www.youtube.com/watch?v=…\nhttps://youtu.be/…"}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>

      <div className="row-inline">
        <label className="field field-inline">
          <span>Kualitas</span>
          <select
            className="input select"
            value={bitrate}
            onChange={(event) => setBitrate(event.target.value)}
          >
            {BITRATES.map((item) => (
              <option key={String(item)} value={String(item)}>
                {item === "V0" ? "V0 (VBR ~245k)" : `${item} kbps`}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? "Mengirim…" : `Submit (${links.length})`}
        </button>
      </div>

      {error ? <div className="form-error">{error}</div> : null}

      {rejected.length > 0 ? (
        <ul className="reject-list">
          {rejected.map((item) => (
            <li key={`${item.url}-${item.error}`}>
              <code>{item.url}</code> — {item.error}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
