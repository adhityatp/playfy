import { useEffect, useState } from "react";
import type { Group } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";
import { Modal } from "./Modal";

export interface GroupPickerProps {
  trackIds: string[];
  onClose: () => void;
  onDone: () => void;
}

export function GroupPicker({ trackIds, onClose, onDone }: GroupPickerProps): React.ReactElement {
  const pushToast = useToasts((state) => state.push);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .groups()
      .then((items) => {
        if (!cancelled) setGroups(items);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function addTo(group: Group): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await api.addGroupTracks(group.id, trackIds);
      pushToast(
        `${result.added} lagu ditambahkan ke "${group.name}"${result.skipped > 0 ? `, ${result.skipped} sudah ada` : ""}.`,
        "success",
      );
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal menambah ke grup.");
    } finally {
      setBusy(false);
    }
  }

  async function createAndAdd(): Promise<void> {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const group = await api.createGroup(name.trim());
      const result = await api.addGroupTracks(group.id, trackIds);
      pushToast(`Grup "${group.name}" dibuat · ${result.added} lagu masuk.`, "success");
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal membuat grup.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Tambah ${trackIds.length} lagu ke grup`} onClose={onClose}>
      {error ? <div className="banner banner-error">{error}</div> : null}

      {loading ? (
        <p className="muted">Memuat grup…</p>
      ) : groups.length > 0 ? (
        <ul className="picker-list">
          {groups.map((group) => (
            <li key={group.id}>
              <button type="button" className="picker-row" disabled={busy} onClick={() => void addTo(group)}>
                <span className="picker-name">{group.name}</span>
                <span className="muted small">{group.trackCount} lagu</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Belum ada grup. Buat grup baru di bawah.</p>
      )}

      <div className="picker-create">
        <label className="field grow">
          <span>Grup baru</span>
          <input
            className="input"
            value={name}
            maxLength={80}
            placeholder="mis. Favorit 2026"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void createAndAdd();
            }}
          />
        </label>
        <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void createAndAdd()}>
          Buat &amp; tambah
        </button>
      </div>
    </Modal>
  );
}
