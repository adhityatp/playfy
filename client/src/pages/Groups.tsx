import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Group } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";
import { FolderIcon } from "../components/Icons";

export function Groups({ authenticated }: { authenticated: boolean }): React.ReactElement {
  const [items, setItems] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const pushToast = useToasts((state) => state.push);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.groups());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat grup.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(): Promise<void> {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.createGroup(name.trim(), description.trim() || undefined);
      setName("");
      setDescription("");
      pushToast("Grup dibuat.", "success");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.status === 401
          ? "Login admin dulu untuk membuat grup."
          : err instanceof Error
            ? err.message
            : "Gagal membuat grup.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Grup manual</p>
          <h1>Grup</h1>
          <p className="muted">
            Kumpulan lagu buatan kamu sendiri — bebas, boleh mencampur artis mana pun. Lagu tetap
            ada di library walau grup dihapus.
          </p>
        </div>
      </header>

      {error ? <div className="banner banner-error">{error}</div> : null}

      {authenticated ? (
        <section className="card">
          <div className="card-head">
            <h2>Buat grup baru</h2>
          </div>
          <div className="row-inline">
            <label className="field grow">
              <span>Nama grup</span>
              <input
                className="input"
                value={name}
                maxLength={80}
                placeholder="mis. Favorit 2026, Nge-gas, Tidur…"
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void create();
                }}
              />
            </label>
            <label className="field grow">
              <span>Deskripsi (opsional)</span>
              <input
                className="input"
                value={description}
                maxLength={200}
                placeholder="catatan singkat"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void create()}>
              {busy ? "Membuat…" : "Buat grup"}
            </button>
          </div>
        </section>
      ) : null}

      {loading ? (
        <div className="card muted">Memuat grup…</div>
      ) : items.length === 0 ? (
        <div className="card">
          <h2>Belum ada grup</h2>
          <p className="muted">
            {authenticated
              ? "Buat grup di atas, lalu tambahkan lagu dari halaman Library (pilih lagu → + Grup)."
              : "Login admin untuk membuat grup."}
          </p>
        </div>
      ) : (
        <div className="group-grid">
          {items.map((group) => (
            <Link key={group.id} to={`/groups/${group.id}`} className="group-card">
              <div className="group-cover">
                {group.coverTrackId ? (
                  <img src={api.trackCoverUrl(group.coverTrackId)} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true"><FolderIcon size={26} /></span>
                )}
              </div>
              <div className="group-info">
                <strong>{group.name}</strong>
                <span className="muted small">{group.trackCount} lagu</span>
                {group.description ? <span className="muted small">{group.description}</span> : null}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
