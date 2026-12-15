import type { Job } from "../../../shared/types";
import { formatDate } from "../lib/format";

const STATUS_LABEL: Record<Job["status"], string> = {
  queued: "Antre",
  running: "Proses",
  ready: "Selesai",
  error: "Gagal",
  interrupted: "Terputus",
  canceled: "Batal",
};

interface JobListProps {
  jobs: Job[];
  loading: boolean;
  onCancel: (id: string) => void | Promise<void>;
  onRetry: (url: string) => void | Promise<void>;
}

export function JobList({ jobs, loading, onCancel, onRetry }: JobListProps): React.ReactElement {
  if (loading && jobs.length === 0) {
    return <div className="card muted">Memuat antrean…</div>;
  }

  return (
    <section className="card">
      <header className="card-head">
        <div className="card-head-row">
          <div>
            <h2>Antrean konversi</h2>
            <p className="muted small">
              Maksimal 2 job paralel. Progres tampil real-time; job yang terputus karena restart
              bisa di-retry.
            </p>
          </div>
          <span className="chip chip-small" title="Riwayat tetap tersimpan di database">
            log selesai/gagal hilang otomatis dalam 10 menit
          </span>
        </div>
      </header>

      {jobs.length === 0 ? (
        <p className="muted">
          Belum ada job. Tempel link di atas untuk memulai — log hasil konversi tampil 10 menit,
          setelah itu hilang dari panel ini (riwayat tetap di database).
        </p>
      ) : (
        <ul className="job-list">
          {jobs.map((job) => {
            const active = job.status === "queued" || job.status === "running";
            const failed = job.status === "error" || job.status === "interrupted";
            return (
              <li key={job.id} className={`job-row status-${job.status}`}>
                <div className="job-main">
                  <div className="job-head">
                    <span className={`status-pill status-${job.status}`}>
                      {STATUS_LABEL[job.status]}
                    </span>
                    <span className="job-url" title={job.sourceUrl ?? ""}>
                      {job.sourceUrl ?? "-"}
                    </span>
                    <span className="muted small">{formatDate(job.createdAt)}</span>
                  </div>

                  <div className="job-bar" aria-hidden="true">
                    <div
                      className="job-bar-fill"
                      style={{ width: `${Math.max(2, Math.min(100, job.progress))}%` }}
                    />
                  </div>

                  <div className="job-msg muted small">
                    {job.error ?? job.message} {job.trackId ? `· track ${job.trackId.slice(0, 8)}…` : ""}
                  </div>
                </div>

                <div className="job-actions">
                  {active ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void onCancel(job.id)}
                    >
                      Batalkan
                    </button>
                  ) : null}
                  {failed && job.sourceUrl ? (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void onRetry(job.sourceUrl as string)}
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
