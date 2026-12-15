# Struktur Folder — Playfy

Status: **sinkron dengan kode 2026-12-15** (P0–P5 selesai). Monorepo npm workspaces
(server + client + shared), pola sama dengan `/root/ytconvert`.

---

## 1. Tree Lengkap (aktual)

```
/root/playfy/
├── .env                       # PORT, AUTH_USER, AUTH_PASSWORD, SESSION_SECRET, CAPTCHA_SECRET — JANGAN commit
├── .env.example               # template aman untuk commit
├── .gitignore                 # .env, storage/, data/, node_modules/, logs/, dist/
├── .dockerignore
├── docker-compose.yml         # service playfy, host network, bind storage/data/logs/bin/.env
├── Dockerfile                 # build stage node:24-slim + runtime node:24-slim + ffmpeg + yt-dlp
├── package.json               # root workspaces: server, client (shared di-import source)
├── package-lock.json
├── README.md
│
├── docs/
│   ├── 00-PRD.md              # scope, alur admin, auto/manual grouping, spec player, AC
│   ├── 01-GOALS.md            # tujuan + metrik + non-goals + definisi selesai
│   ├── 02-FOLDER-STRUCTURE.md # dokumen ini
│   ├── 03-DATA-MODEL.md       # skema SQLite, FTS5, groups, indeks, migrasi
│   ├── 04-API.md              # kontrak REST + SSE + Range + auth captcha
│   ├── 05-ROADMAP.md          # fase P0–P5 + hasil verifikasi tiap fase
│   ├── 06-DEPLOY.md           # docker host-network :3010, env, backup, troubleshooting
│   └── 07-DECISIONS.md        # ADR (SQLite, 320k, auth, grouping, player, tema, cgroup)
│
├── shared/
│   ├── types.ts               # Track, Artist, Group, ArtistDetail, GroupDetail, HistoryItem,
│   │                          # MaintenanceResult, Job, Stats, Health, AuthState, Captcha
│   └── constants.ts           # BITRATES, SESSION_MAX_AGE_SEC, dll
│
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts            # bootstrap: config, migrate, reconcile, listen
│       ├── app.ts              # express app: json, routes, static SPA, error handler
│       ├── config.ts           # baca .env, path, kuota, limit, bitrate default
│       ├── db/
│       │   ├── index.ts        # node:sqlite + WAL + pragma + helper transaksi
│       │   ├── migrate.ts      # runner migrasi (tabel _migrations)
│       │   └── migrations/
│       │       ├── 0001_init.sql    # tracks, groups, group_tracks, plays, jobs, settings, FTS
│       │       └── 0002_sessions.sql
│       ├── middleware/
│       │   ├── auth.ts         # cookie bertanda tangan, requireAdmin, readGate
│       │   ├── captcha.ts      # generate SVG + verifikasi token sekali pakai
│       │   └── rateLimit.ts    # login 5/15m, ingest 20/m
│       ├── routes/
│       │   ├── auth.ts         # captcha, login, logout, me
│       │   ├── tracks.ts       # list/get/patch/delete + stream Range + cover + peaks + download + favorite
│       │   ├── artists.ts      # agregasi artis, tracks, rename/merge (P2)
│       │   ├── groups.ts       # CRUD grup manual + tracks + order (P4)
│       │   ├── history.ts      # POST plays, GET history/recent (P3)
│       │   ├── maintenance.ts  # POST reconcile (P4)
│       │   ├── ingest.ts       # POST youtube (batch urls, admin)
│       │   ├── jobs.ts         # get, list, events (SSE), cancel
│       │   ├── stats.ts        # disk, counts, versions, orphans
│       │   └── health.ts       # public health
│       ├── services/
│       │   ├── ytdlp.ts        # probe info + download bestaudio, parse progress, error mapping
│       │   ├── ffmpeg.ts       # ffprobe, peaks 800 bin, cover 400px
│       │   ├── ingest.ts       # pipeline job: probe → download → save → cover/peaks → insert
│       │   ├── library.ts      # slugify artist_key, insert/list/update/delete, kuota, reconcile
│       │   ├── artists.ts      # aggregate + rename/merge
│       │   ├── groups.ts       # CRUD grup + add/remove/reorder transaksi
│       │   ├── history.ts      # recordPlay, listHistory, recentlyPlayed
│       │   ├── maintenance.ts  # reconcile missing + orphan files
│       │   └── jobs.ts         # queue max 2, SSE broadcaster, DB mirror, boot cleanup
│       ├── lib/
│       │   ├── crypto.ts       # HMAC sign/verify, scrypt, safeEqual
│       │   ├── errors.ts       # ApiError + helpers
│       │   ├── ids.ts          # randomId + captcha alphabet
│       │   ├── log.ts          # JSON logger + rotasi
│       │   ├── sqlite.ts       # shim createRequire("node:sqlite") untuk tsup
│       │   └── validate.ts     # zod: URL youtube, id, payload
│       └── __tests__/
│           ├── p0-smoke.ts     # auth, captcha, gating, rate limit, stats (11 cek)
│           ├── p1-ingest.ts    # ingest nyata 3 lagu + Range + FTS (18 cek)
│           └── api-features.ts # artists, groups, favorite, history (14 cek)
│
├── client/
│   ├── package.json
│   ├── vite.config.ts          # dev proxy /api → :3010
│   ├── tsconfig.json
│   ├── index.html              # theme anti-flash script + manifest + apple-touch-icon
│   ├── public/
│   │   ├── manifest.webmanifest
│   │   ├── sw.js               # service worker app shell (API/audio selalu network)
│   │   ├── favicon.svg
│   │   ├── apple-touch-icon.png
│   │   └── icons/icon-192.png, icon-512.png
│   └── src/
│       ├── main.tsx            # render + apply tema + registrasi SW (prod)
│       ├── App.tsx             # routes + sidebar + PlayerHost + NowPlayingBar + Toaster
│       ├── styles.css          # tema gelap/terang (CSS variables) + player bar + responsive
│       ├── pages/
│       │   ├── Home.tsx        # stats, baru diputar, status fitur
│       │   ├── Library.tsx     # search/sort/filter/pagination/selection/edit/delete
│       │   ├── Artists.tsx     # grid artis (auto grouping)
│       │   ├── ArtistDetail.tsx# lagu per artis + play all/shuffle
│       │   ├── Groups.tsx      # daftar grup + buat grup
│       │   ├── GroupDetail.tsx # isi grup, reorder ↑↓, tambah lagu, rename/hapus
│       │   ├── Search.tsx      # FTS5 debounce 200 ms
│       │   ├── Admin.tsx       # login gate; ingest, jobs, storage, reconcile, kelola artis
│       │   └── Placeholder.tsx # 404
│       ├── components/
│       │   ├── LoginForm.tsx / CaptchaField.tsx
│       │   ├── IngestForm.tsx / JobList.tsx
│       │   ├── Sidebar.tsx / Toaster.tsx / ThemeToggle.tsx
│       │   ├── PlayerHost.tsx  # audio events, keyboard, Media Session, history, preload
│       │   ├── NowPlayingBar.tsx# bar 3 zona ala Spotify
│       │   ├── QueuePanel.tsx / ExpandedPlayer.tsx
│       │   ├── TrackList.tsx   # row generik: play, favorit, queue, download, edit, delete, reorder
│       │   ├── GroupPicker.tsx / TrackEditModal.tsx / Modal.tsx / ArtistManager.tsx
│       │   ├── TrackTable.tsx  # datatable admin: sort, search, pager, bulk delete + file
│       │   └── Icons.tsx       # SVG ikon (play, shuffle, repeat, queue, volume, tema, dll)
│       ├── hooks/
│       │   ├── useAuth.ts
│       │   └── useJobs.ts      # list + SSE progress
│       ├── store/
│       │   ├── player.ts       # zustand persist: queue, index, pos, volume, shuffle, repeat
│       │   ├── theme.ts        # dark/light/system + applyTheme
│       │   ├── favorites.ts    # map favorit + toggle ke API
│       │   └── toast.ts
│       └── lib/
│           ├── api.ts          # fetch wrapper + semua endpoint
│           ├── format.ts       # mm:ss, bytes, tanggal id-ID
│           └── audio.ts        # singleton <audio> + preloader
│
├── storage/                    # bind mount, gitignore
│   ├── library/
│   │   ├── audio/<trackId>.mp3
│   │   ├── covers/<trackId>.jpg
│   │   └── peaks/<trackId>.json
│   └── tmp/ + tmp/orphans/     # per-job + file yatim hasil reconcile
│
├── data/
│   ├── playfy.db               # SQLite WAL
│   └── backup/                 # snapshot + manifest harian
│
├── scripts/
│   ├── backup.sh               # VACUUM INTO + manifest + retensi 14 hari
│   ├── dev.sh
│   ├── hash-password.mjs
│   ├── init-env.mjs
│   └── setup-ytdlp.sh
│
├── bin/
│   └── yt-dlp                  # 40 MB, dari image ytconvert (2026.12.06)
│
└── logs/
    └── app.log                 # rotasi 5 MB
```

### Belum dibangun (sengaja / nanti)
`pages/Settings.tsx`, `pages/TrackDetail.tsx`, `components/SelectionBar.tsx` (fungsinya
inline di `Library.tsx`), `components/StorageMeter.tsx`, `hooks/useKeyboard.ts`
(logika ada di `PlayerHost`), drag-and-drop reorder (sekarang tombol ↑↓),
`POST /api/maintenance/update-ytdlp`, offline cache audio di service worker,
`scripts/restore.sh` (langkah restore ada di `06-DEPLOY.md`).

---

## 2. Aturan Struktur

1. **`shared/types.ts` satu-satunya sumber tipe** server↔client; perubahan kontrak lewat sini dulu.
2. **`storage/` dan `data/` di luar `src/`** dan di-gitignore. Backup = dua path itu.
3. **Satu track = satu `trackId`** (16 char alnum); file selalu `<trackId>.mp3`, judul di DB.
4. **Tidak ada audio di repo/client**; cover di-serve endpoint, bukan static.
5. **Admin terpisah dari frontend**: halaman `/admin` (write) vs halaman dengar (read).
   Read terbuka di LAN; favorit/edit/hapus butuh sesi admin.
6. **Dokumen** diupdate setiap keputusan berubah (catat di `07-DECISIONS.md`).
7. **Test**: app nyata di port ephemeral + `fetch` (bukan mock), data uji dibersihkan sendiri.

---

## 3. Perbedaan dengan ytconvert

| Aspek | ytconvert (:3000) | playfy (:3010) |
| --- | --- | --- |
| Penyimpanan | ephemeral, TTL 120 menit | permanen + kuota 8 GB |
| Katalog | in-memory Map per sesi | SQLite + FTS5 |
| Auth | sesi anonim per IP | admin: user+pass+captcha, read terbuka LAN |
| UI fokus | waveform trim + download | admin ingest + library/artis/grup + player |
| Waveform | editor trim | tidak dibangun; peaks hanya untuk seek bar |
| Pengelompokan | tidak ada | auto by artist + grup manual |
| Job | Map in-memory | Map + mirror tabel `jobs` |
| Player | `<audio>` sederhana | global player + queue persist + Media Session |
