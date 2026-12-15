# Playfy

Streaming lagu yang diambil dari YouTube → MP3, disimpan permanen di server sendiri
(192.168.88.92, port 3010, LAN-only).

Alur: **menu admin** → tempel link YouTube → submit → konversi otomatis di background →
**frontend auto grouping by artist** + **grup manual** buatan user → diputar lewat player
web (queue, shuffle, repeat, search).

Status: **P0–P5 SELESAI (2026-12-15)** — admin ingest YouTube → MP3 320k dengan progress SSE,
library + auto grouping artis + search, player gaya Spotify (queue, shuffle, repeat, seek,
keyboard, Media Session, fullscreen), grup manual, tema gelap/terang, reconcile orphan, dan
deploy Docker (`playfy` container, host network :3010, healthy).

---

## Dokumen

| File | Isi |
| --- | --- |
| `docs/00-PRD.md` | PRD: scope, alur admin, auto/manual grouping, spec player, risiko, AC |
| `docs/01-GOALS.md` | Goals, metrik, non-goals, definisi "selesai" |
| `docs/02-FOLDER-STRUCTURE.md` | Struktur folder lengkap + aturan |
| `docs/03-DATA-MODEL.md` | Skema SQLite (tracks, FTS5, groups, jobs, plays) |
| `docs/04-API.md` | Kontrak REST + SSE + Range + auth captcha |
| `docs/05-ROADMAP.md` | Fase P0–P5, checklist, gate, estimasi |
| `docs/06-DEPLOY.md` | Docker host-network :3010, env, backup, troubleshooting |
| `docs/07-DECISIONS.md` | ADR + keputusan terkunci |

---

## Keputusan Terkunci

| # | Keputusan |
| --- | --- |
| 1 | DB **SQLite** via `node:sqlite` (WAL, FTS5, tanpa native module) |
| 2 | Audio **MP3 320 kbps CBR** default (setting: 128/192/256/320/V0) |
| 3 | **LAN-only**; tunnel Cloudflare di-setup user nanti |
| 4 | Auth admin: **username + password + captcha** (SVG, 5 gagal → 15 menit) |
| 5 | Flow: **admin → link YT → submit → background → library** |
| 6 | **Auto grouping by artist** + **grup manual** dari library |
| 7 | **Tanpa trim editor** |
| 8 | Tujuan: **streaming lagu hasil YouTube→MP3** |
| 9 | Kredensial admin **digenerate** ke `.env` saat P0 (bisa diganti via SFTP) |
| 10 | Captcha = **kombinasi 5 huruf alfabet** |
| 11 | Grup manual **bebas** (boleh lintas artis) |
| 12 | Favorit/liked **ditunda** (grup "Favorit" manual) |

Catatan jujur soal 320k: audio YouTube maks ≈160 kbps, jadi 320k tidak menambah kualitas —
hanya memperbesar file (±830 lagu dalam kuota 8 GB). Opsi V0/256 tersedia di Settings.

---

## Ringkas Teknis

- **Frontend**: React 19 + Vite + Zustand + CSS custom (gelap default)
- **Backend**: Node 24 + Express 5 + TypeScript (tsup), progress via SSE
- **DB**: SQLite + FTS5 (search) + agregasi `artist_key` (auto grouping)
- **Audio**: yt-dlp `bestaudio` → ffmpeg MP3 320k; cover 400px; peaks 800 bin
- **Storage**: `storage/library/{audio,covers,peaks}/<trackId>.*` (permanen, kuota 8 GB)
- **Deploy**: Docker `network_mode: host`, port **3010**, healthcheck loopback
- **Basis**: reuse pipeline `/root/ytconvert` yang sudah live di :3000

---

## Cara Menjalankan

```bash
cd /root/playfy
npm install                 # sekali
npm run init:env            # buat .env + tampilkan kredensial admin (sekali)
npm run build               # client (vite) + server (tsup)
npm start                   # http://192.168.88.92:3010

# clone baru: bin/yt-dlp tidak ikut repo (40 MB) — ambil dulu
bash scripts/setup-ytdlp.sh

# mode development (hot reload, vite di :5173 proxy /api → :3010)
npm run dev

# smoke test end-to-end (11 cek: auth, captcha, gating, rate limit, stats)
npm run test:smoke

# test API P2–P4 (artists, groups, favorite, history; 14 cek, data uji dibersihkan)
npm run test:api

# e2e ingest nyata (unduh 3 lagu dari YouTube, verifikasi mp3/cover/peaks/range)
npm run test:e2e

# deploy Docker (host network :3010, restart unless-stopped)
docker compose up -d --build
```

Yang sudah jalan: login admin (user+pass+captcha), ingest 1–10 link YouTube → MP3 320k
dengan progress real-time (log job tampil 10 menit lalu hilang otomatis), library (search,
sort, filter artis, favorit, pagination, multi-select), halaman artis + rename/merge,
halaman grup manual + reorder, admin 2 submenu (**Convert** + **Daftar lagu** datatable:
sort, search, pilih banyak, hapus lagu + file), player bar
Spotify-style (shuffle, prev/next, repeat, seek, volume, queue panel, fullscreen, keyboard,
Media Session), riwayat putar, reconcile orphan, streaming Range (206/416), tema
gelap/terang/ikut-sistem, PWA manifest + service worker app shell.

- Kredensial admin: `/root/playfy/.env` (`AUTH_USER`, `AUTH_PASSWORD`); ganti kapan saja.
- Database: `data/playfy.db` (WAL, FTS5). Storage: `storage/library/`.
- Log: `logs/app.log` (JSON per baris, rotasi 5 MB) + stdout.
- Healthcheck: `curl -s localhost:3010/api/health`.

## Langkah Berikutnya

1. Buka `http://192.168.88.92:3010` dari HP/laptop di LAN — putar lagu, coba queue + tema.
2. `/admin` → login (kredensial di `.env`) untuk ingest link YouTube dan kelola artis.
3. Backup harian: tambahkan cron `0 3 * * * /root/playfy/scripts/backup.sh`.
4. Tunnel Cloudflare (opsional, manual): lihat `docs/06-DEPLOY.md` bagian 7.

---

## Catatan Legal

Pemakaian pribadi atas konten yang Anda berhak aksesnya. Endpoint write butuh admin;
tidak ada distribusi ulang. Risiko pembatasan YouTube (anti-bot) ditangani lewat update
yt-dlp + cookies opsional.
