# PRD — Playfy (YouTube → MP3 library permanen + streaming web)

Status: **SPEC v1.1 — keputusan user sudah dikunci, menunggu "gas".**
Belum ada kode, belum build, belum deploy.
Tanggal: 2026-12-15
Tujuan produk: **streaming lagu yang diambil dari YouTube, dikonversi ke MP3, disimpan di server.**
Target host: 192.168.88.92 (LXC unprivileged), port `3010`, **LAN-only** (tunnel Cloudflare diurus user nanti).

---

## 1. Ringkasan

Playfy = perpustakaan musik pribadi berbasis web. Admin menempel link YouTube di menu admin,
submit, backend mengonversi ke MP3 di background, menyimpan file + metadata di server.
Frontend langsung menampilkan lagu itu dan **otomatis mengelompokkannya per artis**;
user juga bisa membuat **grup manual** dari library. Semua lagu diputar lewat player web
(queue, shuffle, repeat, search) — tanpa buffering ke YouTube.

Basis teknis (reuse, bukan tulis ulang): `/root/ytconvert` yang sudah live di :3000 —
Express 5 + TypeScript + React/Vite, yt-dlp 2026.12.06, ffmpeg 6.1.1, terbukti di LXC ini.
Yang berubah: storage ephemeral TTL 120 menit → **library permanen**, in-memory Map →
**SQLite**, sesi anonim → **login admin (user + password + captcha)**, fokus UI trim/download →
**library + artist grouping + player**.

---

## 2. Keputusan yang Sudah Dikunci

| # | Keputusan | Nilai |
| --- | --- | --- |
| D1 | Database | **SQLite** via `node:sqlite` bawaan Node 24 (WAL + FTS5), `data/playfy.db` |
| D2 | Kualitas audio | **MP3 320 kbps CBR** default; bisa diubah 128/192/256/V0/320 |
| D3 | Akses | **LAN-only**; tunnel CF disiapkan user sendiri nanti (app tidak diubah) |
| D4 | Auth | **Username + password + captcha** (SVG captcha, pola shopeevid) |
| D5 | Flow utama | **Menu admin → tempel link YT → submit → konversi background → library** |
| D6 | Pengelompokan | **Auto-group by artist** + **grup manual** dari library |
| D7 | Trim/waveform editor | **Tidak dibangun** |
| D8 | Tujuan | Streaming lagu hasil YouTube→MP3 dari server sendiri |
| D9 | Kredensial admin | **Digenerate oleh saya** saat P0: `AUTH_USER` + password acak ditulis ke `.env`; user bisa ubah sendiri via SFTP |
| D10 | Captcha | **Kombinasi huruf alfabet** (5 huruf besar, tanpa angka/karakter ambigu), SVG + token TTL 5 menit |
| D11 | Grup manual | **Bebas** — user boleh mengelompokkan lintas artis, tanpa batasan |
| D12 | Favorit/liked | **Ditunda**; grup manual "Favorit" jadi pengganti di MVP |


Fakta 320k yang wajib dicatat (bukan penolakan):
- Audio source YouTube maks ≈ 160 kbps Opus / 128 kbps AAC. Encode 320k = transcode naik,
  **tidak menambah detail suara**, hanya memperbesar file.
- 320k = 2,4 MB/menit → lagu 4 menit ≈ 9,6 MB → kuota 8 GB ≈ **830 lagu**.
- V0 VBR ≈ 245k → 7,3 MB/lagu, **≈1.100 lagu**, audibly setara.
- Default tetap **320** sesuai permintaan user; opsi V0/256 tersedia di Settings.

---

## 3. Peran & Akses

| Peran | Login | Bisa |
| --- | --- | --- |
| **Admin** (1 akun dari `.env`) | username + password + captcha | Ingest, edit metadata, hapus track, kelola grup, lihat storage/job, update yt-dlp |
| **Pendengar** (perangkat LAN) | tanpa login | Lihat library/artis/grup, search, **putar** lagu, buat antrean lokal |

Endpoint **read** (`GET /tracks`, `/artists`, `/groups`, `/stream`, `/cover`) terbuka di LAN.
Endpoint **write** (`/ingest/*`, `PATCH|DELETE /tracks/*`, `/groups/*`, `/settings`, `/maintenance/*`)
wajib sesi admin. Env `REQUIRE_AUTH_FOR_READ=1` menutup semua read bila nanti tunnel diaktifkan.

Non-goal: multi-user, registrasi, sharing publik, aplikasi native, monetisasi.

---

## 4. Goals (detail `01-GOALS.md`)

| # | Goal | Metrik |
| --- | --- | --- |
| G1 | Ingest cepat & tahan gagal | 1 lagu 4 menit siap ≤ 90 s; sukses ≥ 95% video publik |
| G2 | Library permanen & terkelola | 800+ track @320k tanpa degradasi; search < 100 ms; 0 orphan |
| G3 | Auto-group artis akurat | ≥ 90% lagu masuk artis benar; rename/merge tanpa kehilangan track |
| G4 | Grup manual fleksibel | Bulk select → buat/tambah grup; reorder persist setelah restart |
| G5 | Playback mulus | Start < 500 ms LAN; seek < 300 ms; state pulih setelah reload |
| G6 | Aman & terkontrol | Captcha + rate limit login; write endpoint wajib admin; nol telemetry |
| G7 | Operasional ringan | 1 container, backup = cp, kuota 8 GB terpantau |

---

## 5. Alur Produk

```
1) ADMIN INGEST  →  /admin  (login: username + password + captcha)
     textarea: tempel 1..10 link YouTube → [Submit]
       validasi host/path YouTube, tolak playlist, cek duplikat + cek kuota
       → job queue (max 2 paralel)
       → yt-dlp download bestaudio → ffmpeg → MP3 320k
       → ffprobe (durasi/bitrate) → cover 400px → INSERT tracks
       panel Job: queued / running (progress %) / ready / error  (+ retry/cancel)
     Track ready → langsung tampil di library dan di halaman artisnya.

2) AUTO GROUPING  →  /artists (daftar artis) → /artists/:key (lagu artis)
     Nama artis dari parser "Artist - Title" → fallback channel/uploader.
     Admin bisa rename / merge artis (mis. "QueenVEVO" → "Queen").

3) GRUP MANUAL  →  /library (centang N lagu) → "Buat grup" / "Tambah ke grup"
     /groups/:id : isi grup, drag reorder, play all, rename, hapus
     Grup boleh lintas artis; menghapus grup TIDAK menghapus lagu.

4) PLAYER (global)
     Bottom bar: play/pause, prev/next, seek, volume, shuffle, repeat, queue
     State persist (localStorage): track, posisi, queue, mode, volume
     History dikirim sekali saat 30 s / 50% durasi.
```

---

## 6. Scope Fitur

### MVP (P0–P4)
- **F1 Ingest admin** — 1..10 URL per submit, validasi, antre, progress SSE, cancel, retry,
  error manusiawi (privat / age-restricted / bot check / URL salah / playlist).
- **F2 Konversi & simpan** — yt-dlp `-f bestaudio --extract-audio --audio-format mp3
  --audio-quality 320K`; simpan `storage/library/audio/<trackId>.mp3`,
  cover `covers/<trackId>.jpg`, peaks `peaks/<trackId>.json` (untuk visual seek bar).
- **F3 Metadata** — title, artist, `artist_key` (slug untuk URL/grouping), album, year,
  duration, bitrate, size, youtube_id UNIQUE, source_url, added_at.
- **F4 Library** — list/grid, sort (terbaru/judul/artis), filter (artis), pagination 50,
  multi-select (checkbox), badge status `ready`/`missing`.
- **F5 Auto grouping artis** — agregasi `artist_key`; halaman artis (jumlah lagu, total
  durasi, cover terbaru, Play all / Shuffle); rename & merge artis.
- **F6 Grup manual** — CRUD grup, bulk add/remove, drag reorder, cover dari track terpilih.
- **F7 Search** — FTS5 title/artist/album, debounce 200 ms, < 100 ms.
- **F8 Player** — Range 206, queue context, shuffle, repeat off/all/one, volume, seek,
  keyboard, Media Session, persist state, auto-advance, preload next.
- **F9 Auth** — username+password+captcha; cookie HttpOnly bertanda tangan; captcha berupa
  **kombinasi 5 huruf alfabet** (tanpa angka) di SVG + token TTL 5 menit; 5 gagal/15 menit
  cooldown/IP; guard write endpoint. Kredensial awal digenerate ke `.env`, user bisa ubah.
- **F10 Edit & hapus** — PATCH metadata, DELETE (file+cover+peaks+row), konfirmasi.
- **F11 Stats/health** — track count, disk used/free vs kuota, orphans, versi yt-dlp/ffmpeg.
- **F12 Reconcile** — boot + manual: file tanpa row → `tmp/orphans/`; row tanpa file → `missing`.
- **F13 Riwayat** — `plays` + Recently played. Favorit/liked **ditunda** (grup manual
  "Favorit" dipakai sebagai pengganti di MVP).

### Fase lanjut
- F14 PWA installable + cache shell/cover + Media Session artwork.
- F15 Upload file audio manual (untuk lagu yang tidak ada di YouTube).
- F16 Statistik dengar (top artis, jam per bulan) + purge tidak-diputar > N hari.
- F17 Tunnel Cloudflare (oleh user; app cukup mendukung HTTPS/cookie Secure).
- F18 Batch import playlist YouTube (maks 25) setelah MVP stabil — bukan MVP.

### Tidak dibangun
Trim/waveform editor, equalizer, lirik, rekomendasi ML, multi-user, komentar, sosial.

---

## 7. Arsitektur

```
Browser (React 19 + Vite + Zustand + CSS custom)
  / Home · /artists · /artists/:key · /groups/:id · /library · /search   (read)
  /admin  ingest + kelola + storage                                      (admin session)
        │ LAN HTTP :3010
        ▼
Express 5 (Node 24, TS, tsup)
  routes: auth(+captcha) | tracks | stream | ingest | jobs(SSE) | artists | groups | history | stats | settings | maintenance
  services: ytdlp | ffmpeg | ingest | library | artists | groups | jobs | cover | peaks | cleanup
  db: node:sqlite (WAL) + migrasi SQL
  static: client/dist (SPA fallback)
        ▼
storage/library/{audio,covers,peaks}/<trackId>.*   storage/tmp/<jobId>   data/playfy.db
```

Keputusan teknis (detail `07-DECISIONS.md`):
1. SQLite WAL — single writer; backup 1 file; FTS5 built-in.
2. MP3 320k CBR default, setting bisa 128/192/256/V0/320.
3. Range handler sendiri (`Accept-Ranges`, `Content-Range`, 416, abort) — bukan `express.static`.
4. Docker `network_mode: host` (wajib di LXC ini), port 3010.
5. Job queue in-process max 2 + mirror tabel `jobs` → restart-safe.
6. Artis = agregasi `artist_key` (bukan tabel terpisah); grup manual = tabel `groups`.

---

## 8. Model Data (ringkas — `03-DATA-MODEL.md`)

`tracks` (id, youtube_id UNIQUE, title, artist, **artist_key**, album, year, duration_ms,
bitrate_kbps, size_bytes, file_path, cover_path, peaks_path, source_kind, source_url,
favorite, play_count, last_played_at, status, added_at, updated_at)
`tracks_fts` (FTS5 title/artist/album, trigger sync)
`groups` (id, name, description, cover_track_id, created_at, updated_at)
`group_tracks` (group_id, track_id, position, added_at)
`plays`, `jobs`, `settings`

---

## 9. API (ringkas — `04-API.md`)

```
GET    /api/health                                   publik
GET    /api/auth/captcha                             {captchaId, svg}
POST   /api/auth/login       {username,password,captchaId,captchaAnswer}
POST   /api/auth/logout | GET /api/auth/me

GET    /api/tracks?q&sort&artist&favorite&limit&offset            read
GET    /api/tracks/:id | /:id/stream (Range) | /:id/cover | /:id/peaks | /:id/download
PATCH  /api/tracks/:id | DELETE /api/tracks/:id                   admin
PUT    /api/tracks/:id/favorite                                   admin

GET    /api/artists | GET /api/artists/:key/tracks                read (auto grouping)
PATCH  /api/artists/:key                                          admin (rename/merge)

GET    /api/groups | POST /api/groups                             read / admin
GET    /api/groups/:id | PATCH | DELETE                           read / admin
POST   /api/groups/:id/tracks | DELETE .../tracks/:trackId        admin
PATCH  /api/groups/:id/order                                      admin

POST   /api/ingest/youtube   {urls:[...]} → {jobs:[...]}          admin
GET    /api/jobs/:id | /api/jobs/:id/events (SSE) | ?active=1
DELETE /api/jobs/:id                                              admin (cancel)

GET    /api/history | POST /api/history
GET    /api/stats | GET /api/settings | PATCH /api/settings       admin (PATCH)
POST   /api/maintenance/reconcile | /api/maintenance/update-ytdlp admin
```

CSRF: mutasi kirim `X-Requested-With: playfy`. Error `{error, code}`.
Rate limit: login 5/15 mnt/IP; ingest 20/mnt/IP; history 60/mnt/IP.

---

## 10. Spesifikasi Player

Sidebar (Home, Artis, Grup, Library, Search) + konten + now-playing bar bawah.
Mobile: tab bar bawah + now-playing kompak (safe-area inset).
Kontrol: play/pause, prev/next, seek drag, volume+mute, shuffle, repeat off/all/one,
queue panel (reorder, remove, play next).
Behavior: auto-advance, preload track berikutnya saat 80%, keyboard ±5 s (Shift ±10 s),
Media Session metadata+artwork, state persist, 404 → badge unavailable + skip + toast.
Visual: cover lazy-load, virtualisasi list > 300 item, skeleton, tema gelap default.

---

## 11. Non-Functional

- Performa: API p95 < 100 ms LAN; TTFB stream < 200 ms; first audio < 500 ms; search < 100 ms.
- Skala: 1.000 track / 10 GB; list + search tetap < 100 ms.
- Reliability: restart tidak menghilangkan katalog; job terputus → `interrupted` + retry.
- Keamanan: password scrypt/argon2id, cookie HttpOnly+SameSite=Lax (+Secure bila tunnel),
  captcha wajib, rate limit, validasi `trackId` `[A-Za-z0-9_-]{16}`, whitelist host YouTube,
  tolak path traversal, tidak ada fetch URL arbitrer.
- Privasi: nol request pihak ketiga saat playback (font/ikon lokal, cover dari server).
- Mobile 360×640, kontras ≥ 4,5:1, kontrol ≥ 40 px, semua keyboard-accessible.
- Observability: log JSON 1 baris/request + per job, rotasi 7 hari.

---

## 12. Risiko

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| YouTube anti-bot | Ingest gagal | `YTDLP_COOKIES_FILE`, update yt-dlp dari admin, error jelas, tanpa retry loop |
| 320k + disk 9,3 GB free | Hanya ±830 lagu | Kuota 8 GB + peringatan 90% + opsi V0/256 + purge unplayed |
| Orphan saat crash/hapus | Disk bocor | reconcile saat boot, orphan ke `tmp/orphans/`, tampil di admin |
| Captcha bikin ribet | Login lambat | captcha 5 menit, regenerasi saat gagal, cookie 30 hari |
| Read terbuka di LAN | Orang lain bisa dengar | default LAN-only; `REQUIRE_AUTH_FOR_READ=1` untuk kunci penuh |
| Port bentrok | App mati | 3010 (3000 ytconvert, 8095 shopeevid, 9000/9443 portainer, 12300 webmin) |
| Bridge network LXC gagal | Tak reachable | `network_mode: host` (terbukti di ytconvert) |
| Seek rusak di iOS | Player terasa broken | Range handler custom + test 206/416 + abort |

---

## 13. Acceptance Criteria (MVP)

1. Login: captcha wajib; salah password/captcha → pesan jelas; 5 gagal → 429 selama 15 menit.
2. Admin submit 3 link (watch, youtu.be, shorts) → 3 job → 3 MP3 320k valid (`ffprobe` ±1 s),
   muncul di library dan di halaman artis yang benar.
3. Submit link duplikat → 409 `ALREADY_IN_LIBRARY`, tidak ada file kedua.
4. `GET /api/tracks/:id/stream` + `Range: bytes=1000000-` → 206, `Content-Range` benar,
   seek ke tengah via browser/ffplay berhasil.
5. Auto grouping: ≥ 9/10 lagu uji masuk artis benar; rename artis memindahkan semua track;
   merge dua artis tidak menghilangkan track.
6. Grup manual: pilih 12 track → buat grup → reorder → restart container → urutan identik.
7. Reload di tengah lagu → track + posisi + queue pulih.
8. Hapus track → audio/cover/peaks hilang, row hilang, diskFree bertambah, orphans 0.
9. Restart container saat job jalan → job `interrupted`, tmp bersih, retry sukses.
10. Mobile 360 px tanpa horizontal scroll; now-playing tidak menutupi konten.
11. `/api/health` 200 + versi yt-dlp/ffmpeg/disk; container healthy.

---

## 14. Milestone (detail `05-ROADMAP.md`)

| Fase | Isi | Gate |
| --- | --- | --- |
| P0 | Scaffold + SQLite + auth (user/pass/captcha) + health | login & captcha lolos, schema OK |
| P1 | Admin ingest → MP3 320k + job SSE + library dasar | 3 URL nyata → 3 MP3 valid |
| P2 | Library UI + auto grouping artis + search | grouping benar, search < 100 ms |
| P3 | Player + queue + Range stream + history | 60 menit dengar tanpa error, seek OK |
| P4 | Grup manual + edit/delete + reconcile + mobile/PWA | grup persist, 0 orphan |
| P5 | Docker host-network :3010 + backup + README | healthy, restart aman, backup teruji |

---

## 15. Pertanyaan Kecil — Sudah Dijawab (2026-12-15)

| # | Pertanyaan | Jawaban |
| --- | --- | --- |
| 1 | Username/password admin | **Saya generate** di `.env` saat P0; user ubah sendiri via SFTP |
| 2 | Format captcha | **Kombinasi huruf alfabet** (5 huruf), bukan matematika |
| 3 | Grup manual | **Bebas** — boleh lintas artis, terserah user |
| 4 | Favorit di MVP | **Ditunda**; grup "Favorit" manual cukup |

Satu hal yang masih terbuka (tidak menghalangi P0):
- Update yt-dlp: default tombol di admin (`POST /api/maintenance/update-ytdlp`) dengan
  fallback rebuild image bila binary read-only di container.
