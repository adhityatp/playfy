import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { MaintenanceResult, Stats } from "../../../shared/types";
import type { UseAuth } from "../hooks/useAuth";
import { useJobs } from "../hooks/useJobs";
import { api, ApiClientError } from "../lib/api";
import { formatBytes } from "../lib/format";
import { useToasts } from "../store/toast";
import { LoginForm } from "../components/LoginForm";
import { IngestForm } from "../components/IngestForm";
import { JobList } from "../components/JobList";
import { ArtistManager } from "../components/ArtistManager";
import { TrackTable } from "../components/TrackTable";

type AdminTab = "convert" | "data";

export function Admin({ auth }: { auth: UseAuth }): React.ReactElement {
  if (auth.loading) {
    return (
      <div className="page">
        <div className="card">Memeriksa sesi…</div>
      </div>
    );
  }

  if (!auth.auth.authenticated) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <p className="eyebrow">Admin</p>
            <h1>Masuk untuk mengelola library</h1>
            <p className="muted">
              Setelah login: submenu <strong>Convert</strong> untuk menambah lagu dari YouTube dan
              submenu <strong>Daftar lagu</strong> untuk mengelola / menghapus lagu beserta filenya.
            </p>
          </div>
        </header>
        <LoginForm auth={auth} />
      </div>
    );
  }

  return <AdminPanel auth={auth} />;
}

function AdminPanel({ auth }: { auth: UseAuth }): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const jobsApi = useJobs(15);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: AdminTab = searchParams.get("tab") === "data" ? "data" : "convert";
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<MaintenanceResult | null>(null);

  const load = useCallback(async () => {
    try {
      setStats(await api.stats());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat stats.");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function onLogout(): Promise<void> {
    await auth.logout();
    pushToast("Logout.", "info");
  }

  async function onReconcile(): Promise<void> {
    setReconciling(true);
    try {
      const result = await api.reconcile();
      setReconcileResult(result);
      pushToast(
        `Reconcile selesai: ${result.missing} missing, ${result.orphans} orphan dipindah.`,
        "success",
      );
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Reconcile gagal.", "error");
    } finally {
      setReconciling(false);
    }
  }

  function selectTab(next: AdminTab): void {
    setSearchParams(next === "data" ? { tab: "data" } : {});
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Admin · {auth.auth.user}</p>
          <h1>Panel admin</h1>
          <p className="muted">
            {stats
              ? `${stats.tracks} lagu · ${formatBytes(stats.diskUsedBytes)} dari ${formatBytes(stats.quotaBytes)} kuota`
              : "Memuat ringkasan library…"}
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => void onLogout()}>
          Logout
        </button>
      </header>

      <nav className="admin-tabs" aria-label="Menu admin">
        <button
          type="button"
          className={`admin-tab${tab === "convert" ? " is-active" : ""}`}
          onClick={() => selectTab("convert")}
          aria-current={tab === "convert" ? "page" : undefined}
        >
          Convert
          <span>YouTube → MP3</span>
        </button>
        <button
          type="button"
          className={`admin-tab${tab === "data" ? " is-active" : ""}`}
          onClick={() => selectTab("data")}
          aria-current={tab === "data" ? "page" : undefined}
        >
          Daftar lagu
          <span>Kelola &amp; hapus file</span>
        </button>
      </nav>

      {error ? <div className="banner banner-error">{error}</div> : null}

      {tab === "convert" ? (
        <>
          <section className="grid-cards">
            <article className="card stat">
              <span className="stat-label">Track tersimpan</span>
              <strong className="stat-value">{stats?.tracks ?? "—"}</strong>
            </article>
            <article className="card stat">
              <span className="stat-label">Storage terpakai</span>
              <strong className="stat-value">{stats ? formatBytes(stats.diskUsedBytes) : "—"}</strong>
              <span className="muted small">
                {stats ? `${stats.quotaPercent}% dari ${formatBytes(stats.quotaBytes)}` : ""}
              </span>
            </article>
            <article className="card stat">
              <span className="stat-label">Disk bebas</span>
              <strong className="stat-value">{stats ? formatBytes(stats.diskFreeBytes) : "—"}</strong>
            </article>
            <article className="card stat">
              <span className="stat-label">Missing / orphan</span>
              <strong className="stat-value">
                {stats ? `${stats.missing} / ${stats.orphans}` : "—"}
              </strong>
              <span className="muted small">cek di tab Daftar lagu</span>
            </article>
          </section>

          <IngestForm
            onSubmitted={async () => {
              await jobsApi.refresh();
              await load();
            }}
          />

          <JobList
            jobs={jobsApi.jobs}
            loading={jobsApi.loading}
            onCancel={async (id) => {
              await jobsApi.cancel(id);
            }}
            onRetry={async (url) => {
              await api.ingest([url], 320);
              await jobsApi.refresh();
            }}
          />
        </>
      ) : (
        <>
          <TrackTable onChanged={() => void load()} />

          <ArtistManager onChanged={() => void load()} />

          <section className="card">
            <div className="card-head card-head-row">
              <div>
                <h2>Reconcile storage</h2>
                <p className="muted small">
                  Menandai row yang file MP3-nya hilang dan memindahkan file yatim ke{" "}
                  <code>storage/tmp/orphans</code>.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onReconcile()}
                disabled={reconciling}
              >
                {reconciling ? "Memeriksa…" : "Jalankan reconcile"}
              </button>
            </div>
            {reconcileResult ? (
              <dl className="kv">
                <dt>Missing</dt>
                <dd>{reconcileResult.missing} track ditandai missing</dd>
                <dt>Orphan</dt>
                <dd>{reconcileResult.orphans} file dipindah</dd>
                <dt>Dibebaskan</dt>
                <dd>{formatBytes(reconcileResult.freedBytes)}</dd>
              </dl>
            ) : (
              <p className="muted small">Belum dijalankan pada sesi ini.</p>
            )}
          </section>

          <section className="card">
            <h2>Konfigurasi aktif</h2>
            <dl className="kv">
              <dt>yt-dlp</dt>
              <dd>{stats?.versions.ytdlp ?? "tidak ditemukan"}</dd>
              <dt>ffmpeg</dt>
              <dd>{stats?.versions.ffmpeg ?? "tidak ditemukan"}</dd>
              <dt>Node</dt>
              <dd>{stats?.versions.node ?? "—"}</dd>
              <dt>Database</dt>
              <dd>SQLite WAL · FTS5</dd>
            </dl>
            <button type="button" className="btn" onClick={() => void load()}>
              Refresh
            </button>
          </section>
        </>
      )}
    </div>
  );
}
