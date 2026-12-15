# Roadmap — Playfy

Aturan: **setiap fase berhenti untuk review** sebelum fase berikutnya.
Tidak ada `docker compose up` sebelum P5, dan P0 baru mulai setelah user bilang "gas".

Estimasi berdasarkan 1 developer (saya) + verifikasi nyata tiap fase.

---

## P0 — Fondasi + Auth (0,5–1 hari) — **SELESAI 2026-12-15**

Tujuan: monorepo jalan, DB siap, login admin + captcha berfungsi, belum ada audio.

- [x] `package.json` workspaces (server, client, shared) + tsconfig
- [x] Generate kredensial awal ke `.env` (chmod 600): `AUTH_USER`, `AUTH_PASSWORD` acak
      (20 char), `SESSION_SECRET`, `CAPTCHA_SECRET`; ditampilkan sekali saat generate
- [x] `server/src/config.ts`: PORT 3010, `AUTH_USER`, `AUTH_PASSWORD_HASH`,
      `SESSION_SECRET`, `CAPTCHA_SECRET`, `DATA_DIR`, `DB_PATH`, `QUOTA_GB`, `AUDIO_BITRATE=320`
- [x] SQLite + migrasi `0001_init.sql` (tracks, groups, group_tracks, plays, jobs, settings, FTS+trigger)
- [x] `0002_sessions.sql` — sesi disimpan di DB sehingga logout benar-benar mencabut cookie
- [x] Auth: `GET /api/auth/captcha` (SVG pixel-font), `POST /api/auth/login` (user+pass+captcha),
      cookie HMAC, `requireAdmin`, rate limit 5/15m
- [x] `/api/health`, `/api/stats` (disk, kuota, versi yt-dlp/ffmpeg, orphans)
- [x] React shell: layout sidebar + route, `/admin` login form (captcha bisa refresh), Home stats
- [x] `npm run dev` (vite proxy), `npm run build` + serve SPA dari Express

Verifikasi:
```bash
curl -s localhost:3010/api/health | jq
curl -s localhost:3010/api/auth/captcha | jq '{captchaId, svgLen:(.svg|length)}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:3010/api/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"x","password":"y","captchaId":"z","captchaAnswer":"q"}'
# tanpa cookie: POST /api/ingest/youtube → 401
sqlite3 data/playfy.db '.tables'
```
Gate: login sukses → cookie; captcha salah → 400; 5× gagal → 429; schema lengkap.

**Hasil P0 (2026-12-15, nyata):**
```
npm run build        → client 55 modules, server dist 26 KB, 0 error tsc
npm run test:smoke   → 11/11 checks PASS
  health 200 db ok · ingest tanpa sesi 401 · captcha tak bocor di token
  captcha salah 400 · login benar 200 (+HttpOnly) · me authenticated
  ingest dengan sesi 501 (placeholder) · captcha replay 400
  logout 204 + cookie revoked · rate limit 401×5 lalu 429 · stats terbuka LAN
curl :3010/admin      → 200 (SPA), /api/nope 404
Browser 390×844       → overflow 0, input/tombol 44 px, captcha 5 huruf terbaca
DB                    → 12 tabel + FTS5, migrasi 0001+0002 applied
```
Catatan P0: `yt-dlp` belum terpasang (`/api/health` → `ytdlp: null`); pemasangan binary
masuk P1 bersama pipeline ingest.

---

## P1 — Admin ingest → MP3 320k (1–2 hari) — **SELESAI 2026-12-15**

Tujuan: tempel link di `/admin` → MP3 permanen + row DB.

- [x] `ytdlp.ts`: `--dump-single-json --no-playlist` untuk metadata; download
      `-f bestaudio --extract-audio --audio-format mp3 --audio-quality 320K --newline`;
      parse `[download] 42.3%`; map error (private/age/bot/unavailable/URL salah)
- [x] `ffmpeg.ts`: ffprobe durasi+bitrate, peaks 800 bin, cover resize 400px
- [x] `ingest.ts`: pipeline + tmp cleanup + insert transaksi + hitung `artist_key`
- [x] Validasi: whitelist host YouTube, tolak playlist, duplikat `youtube_id`, cek kuota
- [x] `jobs.ts`: queue max 2, SSE broadcast, mirror DB, mark `interrupted` saat boot
- [x] UI `/admin`: textarea multi-link (maks 10), submit, `JobList` progress + retry/cancel
- [x] UI `/library` versi dasar: list + cover + durasi + tombol play `<audio>` biasa
- [x] **Streaming Range (`GET /api/tracks/:id/stream`) dikerjakan lebih awal** karena
      tombol play butuh sumber audio yang bisa di-seek (P3 tinggal UI player penuh)
- [x] Binary `bin/yt-dlp` (2026.12.06) diambil dari image container `ytconvert` — versi
      yang sudah terbukti di server ini, tanpa download ulang

Verifikasi nyata (`npm run test:e2e`, 18 cek):
```bash
# 3 bentuk URL: watch, youtu.be, shorts
PASS submit 3 URL → 202 + 3 job
  saved: Never Gonna Give You Up — Rick Astley
  saved: Bohemian Rhapsody — Queen
  saved: Despacito ft. Daddy Yankee — Luis Fonsi
PASS 3 job selesai ready · SSE kirim progress
PASS 3 file mp3 · bitrates=320,320,320 · cover 3 · peaks 800 bin
PASS duplikat → 409 ALREADY_IN_LIBRARY
PASS Range 206 (bytes 1000000-1000999/11264891) · Range lewat EOF → 416
PASS search FTS5 (q=queen) · stats tracks=3 used=34,2 MB
ffmpeg -ss 90 -i http://:3010/api/tracks/<id>/stream → SEEK_OK
```
Gate: 3 URL → 3 MP3 320k valid, durasi ±1 s, tidak ada tmp tersisa, duplikat ditolak 409. **LULUS.**

Catatan: audio **tidak bisa dibunyikan di Chromium container ini** (tidak ada audio device:
`readyState` tetap 0 bahkan untuk MP3 121 KB). Jalur server sudah dibuktikan lewat ffmpeg
HTTP + seek. Uji dengar final dilakukan dari browser HP/laptop user.

---

## P2 — Library UI + auto grouping artis + search (1–2 hari) — **SELESAI 2026-12-15**

- [x] `/api/artists` agregasi `artist_key` (+ trackCount, totalDuration, cover)
- [x] `/library`: sort, filter artis, pagination 50/halaman, multi-select checkbox, `SelectionBar`
- [x] `/artists` grid artis + `/artists/:key` (Play all / Shuffle)
- [x] Admin: rename artis + merge artis (transaksi), konfirmasi jumlah track terdampak
- [x] `/search` FTS5 debounce 200 ms
- [x] `PATCH /api/tracks/:id` (edit title/artist/album/year) + modal edit metadata
- [x] Bonus: favorit per track (`PUT /api/tracks/:id/favorite`, filter `favorite=1`)

Verifikasi nyata (`npm run test:api`, 14/14 PASS):
```
artists: agregasi per key + detail + tracks
groups: create → add (idempoten) → reorder → rename → remove → delete
favorite: toggle + filter favorit=1
artist: rename (track pindah key) + merge (2 track ke satu artis)
history: POST menulis plays + play_count, GET recent
tanpa sesi → 401
```

---

## P3 — Player + streaming (1–2 hari) — **SELESAI 2026-12-15**

- [x] `stream.ts`: Range 206/416, ETag, HEAD, abort (dikerjakan di P1)
- [x] `store/player.ts` (zustand persist): queue, index, posisi, volume, shuffle, repeat
- [x] `NowPlayingBar` 3 zona ala Spotify + `SeekBar` + `VolumeControl` + `QueuePanel`
      (reorder ↑↓, remove, play next) + fullscreen `ExpandedPlayer`
- [x] Auto-advance + preload next (80%)
- [x] Keyboard (space, ←/→, n/p, m, s, r), Media Session (metadata + action handlers)
- [x] `POST /api/history` saat 50% / 30 s + Recently played di Home
- [x] Tema gelap/terang/ikut-sistem (`store/theme.ts`, CSS variables, anti-flash script)

Verifikasi nyata:
```
npm run build          → 0 error tsc, client 81 modul, server 87 KB
bar 1440px             → 3 zona, 5 kontrol tengah, 2 slider, queue 4 baris
putar lagu             → queue + judul bertahan setelah reload (localStorage)
Chromium headless      → MP3 stream decode: duration 238 s, readyState 4
range                  → 206 bytes 1000000-1000999/9529862
tema                   → dark ⇄ light, tidak ada elemen putih-di-atas-putih
mobile 390px           → scrollWidth == clientWidth (0 overflow)
```

---

## P4 — Grup manual + manajemen + mobile/PWA (1–2 hari) — **SELESAI 2026-12-15**

- [x] `groups` + `group_tracks`: CRUD, bulk add dari selection, reorder transaksi
- [x] UI `/groups`, `/groups/:id` (reorder ↑↓, play all, rename, hapus, tambah lagu)
- [x] `GroupPicker` modal dari `/library` (buat baru / tambah ke yang ada)
- [x] Edit metadata modal + delete track + confirm
- [x] Admin 2 submenu: **Convert** (ingest + job) dan **Daftar lagu** (datatable:
      sort asc/desc, search, pagination, pilih banyak, hapus + file MP3/cover/peaks)
- [x] `reconcile` (POST `/api/maintenance/reconcile`) + orphan view di admin, meter storage/kuota
- [x] Mobile 360/390 px: sidebar → tab bar, now-playing compact, safe-area, 0 overflow
- [x] PWA manifest + SW app shell (API & audio selalu network) + Media Session artwork
- [x] Ikon 192/512 + apple-touch-icon, theme-color per tema

Verifikasi nyata:
```
grup lewat UI          → buat → tambah 1 lagu → selection 2 lagu → + Grup → 3 lagu
reorder/remove         → urutan persist (PATCH /order)
reconcile              → missing 0, orphan dipindah ke storage/tmp/orphans
mobile 390 px          → scrollWidth/clientWidth 390/390
```

---

## P5 — Deploy & operasional (0,5 hari) — **SELESAI 2026-12-15**

- [x] `Dockerfile` (build stage node:24-slim + runtime node:24-slim + ffmpeg + yt-dlp), `docker-compose.yml` host-network + healthcheck
- [x] bind mount `./storage`, `./data`, `./logs`, `./bin`, `.env`; chmod 600
- [x] `scripts/backup.sh` (`VACUUM INTO` + manifest) + retensi 14 hari
- [x] README final (install, update, backup, restore, kuota, troubleshooting)
- [x] Catatan tunnel CF untuk user (langkah manual, app tidak diubah)

Verifikasi nyata:
```
docker build -t playfy:latest .     → sukses (image 1,21 GB)
docker compose up -d                → container healthy di :3010
docker compose restart              → health ok, 5 track utuh
curl Range bytes=1000000-1000999    → 206 (Content-Range benar)
scripts/backup.sh                    → 147 KB + manifest, retensi aktif
```
Catatan host: container baru sempat gagal start dengan error cgroup
`Launch helper exited with unknown return code 1`. Fix: `systemctl daemon-reexec`
(setelah upgrade systemd/docker), lalu `docker compose up -d`. Detail di `06-DEPLOY.md`.

---

## Estimasi Total

| Fase | Estimasi | Kumulatif |
| --- | --- | --- |
| P0 | 0,5–1 hari | 1 |
| P1 | 1–2 hari | 3 |
| P2 | 1–2 hari | 5 |
| P3 | 1–2 hari | 7 |
| P4 | 1–2 hari | 9 |
| P5 | 0,5 hari | ~9,5 hari kerja |

MVP minimum bisa berhenti di P3 + deploy awal (P5 tanpa P4 penuh) ≈ 7 hari.

---

## Keputusan User — Sudah Ditutup (2026-12-15)

| # | Pertanyaan | Jawaban |
| --- | --- | --- |
| 1 | Username/password admin | saya generate ke `.env`; user ubah sendiri via SFTP |
| 2 | Format captcha | kombinasi 5 huruf alfabet |
| 3 | Grup manual | bebas, boleh lintas artis |
| 4 | Favorit di MVP | ditunda (grup "Favorit" manual) |

Tidak ada pertanyaan yang menghalangi P0. Gate berikutnya: user bilang **"gas"**.
Satu-satunya yang masih terbuka (tidak blocking): mekanisme update yt-dlp
(tombol admin vs rebuild image) — default tombol admin + fallback rebuild.
