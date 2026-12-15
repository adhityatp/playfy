# Data Model — Playfy (SQLite)

Driver `node:sqlite` bawaan Node 24 (`DatabaseSync`, sinkron, single writer), WAL,
file `data/playfy.db`. Tanpa ORM: query SQL bertipe langsung di route/service.
Migrasi SQL manual + tabel `_migrations`.

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA wal_autocheckpoint = 1000;
```

---

## 1. `tracks`

| Kolom | Tipe | Catatan |
| --- | --- | --- |
| `id` | TEXT PK | nanoid 16, dipakai sebagai nama file |
| `youtube_id` | TEXT UNIQUE | 11 char; anti-duplikat |
| `title` | TEXT NOT NULL | dari yt-dlp, bisa diedit |
| `artist` | TEXT | display: parser "Artist - Title" → fallback channel/uploader |
| `artist_key` | TEXT NOT NULL | slug lowercase (mis. `queen`), dipakai URL `/artists/:key` |
| `album` | TEXT NULL | boleh kosong |
| `year` | INTEGER NULL | dari `upload_date` |
| `duration_ms` | INTEGER NOT NULL | ffprobe |
| `bitrate_kbps` | INTEGER NOT NULL | default 320 |
| `size_bytes` | INTEGER NOT NULL | os.stat |
| `file_path` | TEXT NOT NULL | relatif `storage/library/audio/<id>.mp3` |
| `cover_path` | TEXT NULL | relatif `storage/library/covers/<id>.jpg` |
| `peaks_path` | TEXT NULL | relatif `storage/library/peaks/<id>.json` |
| `source_kind` | TEXT NOT NULL | `youtube` (nanti `upload`) |
| `source_url` | TEXT | URL asli (untuk re-ingest) |
| `favorite` | INTEGER DEFAULT 0 | 0/1 |
| `play_count` | INTEGER DEFAULT 0 | diupdate dari history |
| `last_played_at` | INTEGER NULL | epoch ms |
| `status` | TEXT DEFAULT 'ready' | `ready` \| `missing` \| `deleting` |
| `added_at` | INTEGER NOT NULL | epoch ms |
| `updated_at` | INTEGER NOT NULL | epoch ms |

```sql
CREATE UNIQUE INDEX idx_tracks_youtube ON tracks(youtube_id) WHERE youtube_id IS NOT NULL;
CREATE INDEX idx_tracks_added      ON tracks(added_at DESC);
CREATE INDEX idx_tracks_artist_key ON tracks(artist_key, title);
CREATE INDEX idx_tracks_artist      ON tracks(artist, title);
CREATE INDEX idx_tracks_fav        ON tracks(favorite) WHERE favorite = 1;
CREATE INDEX idx_tracks_last       ON tracks(last_played_at DESC);
```

`artist_key` adalah kunci grouping otomatis. Rename/merge artis = satu UPDATE massal
(`artist` + `artist_key`) dalam transaksi, **tidak** membuat tabel artis terpisah —
artis adalah agregasi, bukan entitas yang bisa yatim.

---

## 2. `tracks_fts` (FTS5)

```sql
CREATE VIRTUAL TABLE tracks_fts USING fts5(
  title, artist, album,
  content='tracks', content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);
-- trigger AFTER INSERT/UPDATE/DELETE pada tracks (bukan rebuild tiap request)
```

Query: `SELECT rowid FROM tracks_fts WHERE tracks_fts MATCH ? ORDER BY rank LIMIT 50`,
input dibersihkan (escape `"`, tiap kata + `*`). Fallback `LIKE` bila FTS error (log warning).

---

## 3. `groups` (grup manual)

| Kolom | Tipe | Catatan |
| --- | --- | --- |
| `id` | TEXT PK | nanoid 12 |
| `name` | TEXT NOT NULL | unik case-insensitive |
| `description` | TEXT NULL | |
| `cover_track_id` | TEXT NULL | FK tracks(id) ON DELETE SET NULL |
| `created_at` / `updated_at` | INTEGER | |

```sql
CREATE UNIQUE INDEX idx_groups_name ON groups(lower(name));
```

## 4. `group_tracks`

```sql
CREATE TABLE group_tracks (
  group_id  TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  track_id  TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  added_at  INTEGER NOT NULL,
  PRIMARY KEY (group_id, track_id)
);
CREATE INDEX idx_gt_order ON group_tracks(group_id, position);
```

- Bulk add dari selection: satu transaksi, `position` = max+1 berturut.
- Reorder: kirim `trackIds` → update `position` 0..n-1 dalam transaksi.
- Hapus grup: cascade `group_tracks`; `tracks` tidak tersentuh.

---

## 5. `plays` (riwayat)

| Kolom | Tipe | Catatan |
| --- | --- | --- |
| `id` | INTEGER PK AUTOINCREMENT | |
| `track_id` | TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE | |
| `played_at` | INTEGER NOT NULL | epoch ms |
| `ms_played` | INTEGER DEFAULT 0 | |
| `context` | TEXT NULL | `library` \| `artist:<key>` \| `group:<id>` \| `search` |

```sql
CREATE INDEX idx_plays_time  ON plays(played_at DESC);
CREATE INDEX idx_plays_track ON plays(track_id, played_at DESC);
```

Catat sekali saat 30 s **atau** 50% durasi; `play_count`/`last_played_at` diupdate
di transaksi sama. Retensi 180 hari.

---

## 6. `jobs`

| Kolom | Tipe | Catatan |
| --- | --- | --- |
| `id` | TEXT PK | nanoid 16 |
| `kind` | TEXT | `youtube` \| `upload` \| `reconcile` |
| `status` | TEXT | `queued\|running\|ready\|error\|interrupted\|canceled` |
| `progress` | INTEGER | 0–100 |
| `message` | TEXT | teks manusiawi |
| `source_url` | TEXT NULL | untuk retry |
| `track_id` | TEXT NULL | hasil |
| `error` | TEXT NULL | |
| `created_at` / `updated_at` | INTEGER | |

Runtime di `Map` (SSE cepat), tabel = mirror. Saat boot: `queued|running` → `interrupted`,
tmp dibersihkan, UI menawarkan retry.

---

## 7. `settings`

| key | default | arti |
| --- | --- | --- |
| `quota_gb` | 8 | kuota lunak library |
| `audio_bitrate` | 320 | 128/192/256/320 (CBR) atau `V0` |
| `max_track_minutes` | 15 | tolak track lebih panjang |
| `require_auth_for_read` | 0 | 1 = semua read wajib login (untuk tunnel) |
| `theme` | dark | dark/light |

Client-only (volume, shuffle, posisi) tetap di localStorage.

---

## 8. Estimasi Ukuran & Kuota (disk 9,3 GB free saat ini)

| Bitrate | MB/menit | Lagu 4 menit | Muat di kuota 8 GB |
| --- | --- | --- | --- |
| 128k CBR | 0,96 | 3,8 MB | ±2.100 |
| 192k CBR | 1,44 | 5,8 MB | ±1.400 |
| 256k CBR | 1,92 | 7,7 MB | ±1.050 |
| V0 VBR (~245k) | 1,84 | 7,3 MB | ±1.100 |
| **320k CBR (default user)** | **2,40** | **9,6 MB** | **±830** |

Cover 400px jpg ≈ 40–80 KB, peaks json ≈ 8–15 KB per track (bisa diabaikan).

Kuota dicek **sebelum** ingest (estimasi dari `duration` info yt-dlp) dan **sesudah**
(ukuran nyata). Lewat kuota → job `error` "kuota penuh, hapus X lagu".

Catatan kualitas: source YouTube maks ≈160 kbps; 320k memperbesar file tanpa menambah
detail. Opsi V0 memberi kualitas setara dengan ±25% lebih hemat.

---

## 9. Reconcile (anti-orphan)

Boot + tombol di admin:

1. `SELECT id,file_path FROM tracks` → `existsSync` gagal → `status='missing'`.
2. `readdir(audio/)` file tanpa row → pindah `storage/tmp/orphans/` (tidak langsung hapus).
3. `readdir(covers|peaks/)` tanpa audio → dianggap sampah, hapus.
4. Return `{missing, orphans, freedBytes}` → tampil di `/api/stats` + admin.

---

## 10. Migrasi

```
server/src/db/migrations/
  0001_init.sql      -- tracks, groups, group_tracks, plays, jobs, settings, FTS + trigger
  0002_sessions.sql  -- sessions (jti, user, exp) untuk revoke logout
```

Runner: baca terurut, jalankan yang belum ada di `_migrations` dalam transaksi, log versi.
SQL ditulis manual agar terbaca user dan produksi terkontrol.
