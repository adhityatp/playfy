# Keputusan Arsitektur (ADR ringkas)

Format: keputusan — alasan — konsekuensi. Semua di bawah sudah **dikunci** berdasarkan
jawaban user 2026-12-15, kecuali yang ditandai "terbuka".

---

## ADR-001: Node + Express 5 + TypeScript (reuse pola ytconvert)
- **Alasan**: `/root/ytconvert` live di :3000 (healthy), spawn yt-dlp, progress parsing,
  error mapping anti-bot, build tsup, vitest — semuanya sudah teruji di LXC ini.
- **Konsekuensi**: menulis pipeline dari nol hanya menambah risiko bug.

## ADR-002: SQLite via `node:sqlite` (bukan better-sqlite3)
- **Alasan**: keputusan user SQLite. Driver **built-in Node 24** (`DatabaseSync`) dipilih
  setelah scaffold: tidak butuh native module/prebuild (LXC unprivileged, ABI 137),
  zero dependency, API sinkron sama seperti better-sqlite3, FTS5 tersedia (diverifikasi).
- **Deviasi dari dokumen awal**: Drizzle ORM tidak dipakai; query ditulis sebagai SQL
  bertipe di `db/queries`/route. Menghemat satu layer tanpa kehilangan kontrol.
- **Jebakan yang sudah diatasi**: esbuild/tsup menulis ulang `import "node:sqlite"` menjadi
  `import "sqlite"` sehingga runtime gagal; diakali lewat `createRequire` di
  `server/src/lib/sqlite.ts` (specifier tidak disentuh bundler).
- **Konsekuensi**: tetap single-writer/WAL; migrasi SQL manual; migrasi ke driver lain
  cukup ganti `lib/sqlite.ts` + `db/index.ts`.

## ADR-014: Sesi disimpan di DB (`sessions`) agar logout benar-benar mencabut cookie
- **Alasan**: saat smoke test, cookie lama masih valid setelah logout pada desain token
  stateless. Registry sesi server-side membuat logout = DELETE row.
- **Konsekuensi**: tabel `sessions` (jti, user, exp, created_at); sesi kedaluwarsa
  dipangkas saat boot; restart tidak membatalkan sesi aktif.

## ADR-015: Captcha digambar sebagai pixel-font `<rect>`, bukan `<text>`
- **Alasan**: teks SVG terekspos sebagai node DOM sehingga bisa dibaca script (captcha
  jadi sia-sia). Kode jawaban juga tidak lagi disimpan di dalam token — token hanya berisi
  `jti` + `exp`, kode ada di memori server.
- **Konsekuensi**: satu-satunya cara membaca captcha adalah melihat gambarnya; rate limit
  tetap menjadi lapisan utama. 5×8 bitmap, huruf I/O dihilangkan agar tidak ambigu.

## ADR-003: MP3 320 kbps CBR default (HD versi user)
- **Alasan**: keputusan user ("320k atau setara HD suara bagus").
- **Fakta**: source YouTube maks ≈160 kbps Opus / 128 kbps AAC → 320k tidak menambah
  detail, hanya memperbesar file (9,6 MB per lagu 4 menit). Kuota 8 GB → ±830 lagu.
- **Konsekuensi**: setting `AUDIO_BITRATE` bisa 128/192/256/320/V0 dan bisa diubah tanpa
  rebuild. Dokumentasi menyebut V0 sebagai opsi kualitas-setara yang 25% lebih hemat.

## ADR-004: Storage permanen, nama file = `trackId`
- **Alasan**: rename metadata tidak menyentuh file; `id` `[A-Za-z0-9_-]{16}` tidak bisa
  path traversal; dedupe via `youtube_id` UNIQUE.
- **Konsekuensi**: nama file tidak human-readable → download endpoint menyusun
  `Artist - Title.mp3` dari DB.

## ADR-005: Range handler sendiri, bukan `express.static`
- **Alasan**: seek di iOS Safari, preload, `Content-Range`/416 yang benar.
- **Konsekuensi**: wajib dites eksplisit (206, 416, HEAD, abort saat pindah track).

## ADR-006: Auth admin = username + password + captcha, cookie HMAC
- **Alasan**: keputusan user (user pass + captcha). Captcha SVG + token bertanda tangan
  sudah terbukti di shopeevid (5 gagal → cooldown 15 menit).
- **Format captcha**: kombinasi **5 huruf alfabet** acak (tanpa angka; hindari O/0/I/1),
  dirender SVG + noise. Token bertanda tangan `CAPTCHA_SECRET`, TTL 5 menit, sekali pakai.
- **Kredensial awal**: digenerate saat P0 (`AUTH_USER` + password 16+ char) dan ditulis ke
  `.env` (chmod 600); user bisa mengganti kapan saja via SFTP tanpa rebuild.
- **Konsekuensi**: login butuh 2 langkah (ambil captcha → submit), captcha sekali pakai.
  Tidak ada JWT, tidak ada API key.

## ADR-007: Read terbuka di LAN, write wajib admin
- **Alasan**: keputusan user "LAN-only" + perangkat lain harus bisa langsung memutar lagu;
  mengetik captcha di TV/HP tiap kali tidak praktis.
- **Konsekuensi**: `REQUIRE_AUTH_FOR_READ=1` disiapkan untuk saat tunnel aktif
  (atau bila user mau semua terkunci sejak awal).

## ADR-008: Auto grouping artis = agregasi `artist_key`, bukan tabel artis
- **Alasan**: keputusan user (auto grouping by artist). Tanpa tabel artis, rename/merge
  = satu UPDATE; tidak ada risiko artis yatim atau track tanpa artis.
- **Konsekuensi**: artist_key dihitung dari nama (slug) saat insert; rename artis
  menghitung ulang semua track terkait dalam transaksi.

## ADR-009: Grup manual = `groups` + `group_tracks` (bukan "playlist")
- **Alasan**: keputusan user "manual group oleh user by library". Playlist berurutan
  tetap dibutuhkan untuk reorder, jadi strukturnya identik, hanya dinamai grup.
- **Kebebasan isi**: user boleh mengelompokkan **lintas artis** — tidak ada constraint
  `group_id + artist_key`; satu grup bebas memuat lagu siapa pun.
- **Konsekuensi**: satu konsep user-facing ("Grup"); queue player tetap client-side.

## ADR-009b: Favorit/liked (semula ditunda, kini aktif)
- **Alasan**: player ala Spotify butuh tombol simpan; biaya implementasi kecil (kolom
  `favorite` sudah ada). Endpoint `PUT /api/tracks/:id/favorite` + filter `favorite=1`.
- **Konsekuensi**: tombol ♥ di track list dan tombol + di player bar; butuh sesi admin
  (toast "login admin dulu" bila tidak). Grup manual tetap tersedia untuk koleksi lain.

## ADR-010: Job queue in-process (max 2) + mirror tabel `jobs`
- **Alasan**: 1 pengguna; menghindari Redis/Celery; restart-safe via DB.
- **Konsekuensi**: tidak lintas proses; job terputus ditandai `interrupted`.

## ADR-011: Port 3010 + `network_mode: host`
- **Alasan**: 3000 dipakai ytconvert; bridge networking gagal di LXC unprivileged.
- **Konsekuensi**: cek port saat deploy; healthcheck via loopback.

## ADR-012: Tidak membangun trim editor / equalizer / lirik
- **Alasan**: keputusan user (tidak perlu trim). Peaks waveform tetap dihitung tapi hanya
  dipakai untuk visual seek bar (opsional di UI).
- **Konsekuensi**: scope lebih kecil; ytconvert tetap dipakai untuk kebutuhan trim terpisah.

## ADR-013: Frontend React 19 + Vite + Zustand, CSS custom
- **Alasan**: player butuh kontrol granular + state persisten cepat; hindari bundle besar.
- **Konsekuensi**: komponen (seek, queue, multi-select) ditulis sendiri.

---

## ADR-016: Streaming Range dikerjakan di P1 (bukan P3)
- **Alasan**: tombol play di library butuh endpoint audio yang bisa di-seek; tanpa Range,
  iOS Safari tidak bisa memutar dan browser mengunduh seluruh file.
- **Konsekuensi**: `GET /api/tracks/:id/stream` sudah final (206/416/HEAD/abort, ETag,
  Content-Range benar), `ffmpeg -ss 90` lewat HTTP terbukti bisa seek. P3 tinggal UI player
  (queue, shuffle, repeat, persist state).
- **Jebakan**: cleanup stream harus `res.on("close")`, bukan `req.on("close")` — kalau salah,
  stream bisa diputus sebelum body selesai.

## ADR-017: Pembersihan judul & artis otomatis
- **Aturan**: kalau info yt-dlp punya `track` + `artist` (YouTube Music) pakai itu; kalau
  tidak, pecah judul pada `" - "` jadi Artis - Judul; artis fallback ke channel.
- **Noise**: grup bracket `(…)`/`[…]` hanya dibuang bila **semua** katanya noise
  (`official`, `video`, `audio`, `lyrics`, `4k`, `remaster`, `hd`, …), sehingga
  `(feat. Daddy Yankee)` tetap dipertahankan. Channel `- Topic` / `VEVO` / `Official`
  dipangkas untuk memperbaiki grouping.
- **Konsekuensi**: "Bohemian Rhapsody (Official Video Remastered)" → "Bohemian Rhapsody";
  rename/merge tetap tersedia di P2 untuk kasus yang meleset.

## ADR-018: Binary yt-dlp berasal dari image `ytconvert`
- **Alasan**: versi 2026.12.06 sudah terbukti bisa mengambil audio dari IP server ini
  (anti-bot), tanpa mengunduh ulang dari GitHub.
- **Konsekuensi**: `bin/yt-dlp` (40 MB, executable) tidak di-commit; `scripts/setup-ytdlp.sh`
  tetap disiapkan untuk mesin baru. Update: `./bin/yt-dlp -U` atau rebuild image (P5).

## ADR-019: Player bar 3 zona + tema gelap/terang/ikut-sistem
- **Alasan**: user minta tampilan player mengikuti referensi Spotify (kiri info lagu +
  tombol simpan, tengah transport + timeline, kanan queue/volume/fullscreen). Tema
  ditambahkan agar nyaman di HP siang/malam.
- **Implementasi**: satu `<audio>` global di `lib/audio.ts` dikendalikan `store/player.ts`
  (zustand persist: queue, index, posisi, volume, shuffle, repeat). `PlayerHost` menangani
  event audio, keyboard, Media Session, history. Tema = CSS variables pada
  `html[data-theme]` + `store/theme.ts` (localStorage, ikut `prefers-color-scheme`, script
  anti-flash di `index.html`).
- **Konsekuensi**: player tidak terikat halaman (musik lanjut saat navigasi); reload
  memulihkan queue + posisi (tidak autoplay, browser memblokir tanpa gesture).
  Tema belum disinkron ke server — per perangkat, sesuai preferensi masing-masing.

## ADR-020: Reconcile orphan memindahkan file, tidak menghapus
- **Alasan**: file audio yatim (mis. job crash) tak boleh hilang tanpa jejak.
- **Konsekuensi**: `POST /api/maintenance/reconcile` menandai row `missing` dan memindah
  file tanpa referensi ke `storage/tmp/orphans/<timestamp>-<file>` (dotfile seperti
  `.gitkeep` dilewati). User bisa hapus manual setelah yakin.

## ADR-021: Docker tetap dipakai; cgroup host butuh `systemctl daemon-reexec`
- **Alasan**: compose + host network konsisten dengan service lain di LXC ini.
  Setelah upgrade systemd/docker, container baru gagal start dengan error cgroup
  `Launch helper exited with unknown return code 1` — bukan bug aplikasi.
- **Konsekuensi**: jalankan `systemctl daemon-reexec` sekali (tanpa mematikan container
  lama), lalu `docker compose up -d`. Jika terulang setelah upgrade, ulangi perintah itu.

## ADR-022: Log job di UI hanya 10 menit (bukan permanen)
- **Alasan**: user ingin panel Convert tidak menumpuk; riwayat lengkap tetap dibutuhkan untuk
  audit, jadi cukup disembunyikan dari UI, bukan dihapus dari DB.
- **Implementasi**: `JOB_LOG_TTL_MS = 10 menit` di `shared/constants.ts`;
  `visibleJobs()` menyaring job terminal berdasarkan `updatedAt`. Job `queued`/`running`
  selalu tampil. Ticker 15 detik + polling 4 detik membuat log hilang tanpa reload.
- **Konsekuensi**: baris `jobs` di DB tidak pernah dipangkas otomatis (bisa dibersihkan manual
  bila perlu); tabel jadi ringan karena UI hanya menerima limit 15 job terbaru.

## Sudah Ditutup (2026-12-15)

| # | Pertanyaan | Jawaban |
| --- | --- | --- |
| 1 | Username admin + password awal | digenerate saya → `.env`; user ubah via SFTP |
| 2 | Captcha 5 huruf gambar vs matematika | 5 huruf alfabet |
| 3 | Grup manual lintas artis? | bebas, terserah user |
| 4 | Favorit/liked di MVP? | awalnya ditunda, akhirnya diaktifkan di P2 (player + track list) |

## Sisa Terbuka (tidak blocking)

| # | Pertanyaan | Default bila tidak dijawab |
| --- | --- | --- |
| 5 | Update yt-dlp dari UI vs rebuild image | tombol admin + fallback rebuild |
| 6 | Nama final & domain | "Playfy"; `play.<domain>` saat tunnel |
