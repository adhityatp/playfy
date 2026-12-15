# Deploy & Operasional — Playfy

Status: **TERPASANG** — container `playfy` jalan di `:3010` (host network), healthy,
restart unless-stopped. Backup script siap; cron tinggal ditambahkan.

---

## 1. Target Environment (fakta dari server)

| Item | Nilai |
| --- | --- |
| Host | 192.168.88.92, Proxmox LXC **unprivileged** |
| Docker | CE 29 + Compose, wajib `network_mode: host` (bridge gagal: sysctl `ip_unprivileged_port_start` read-only) |
| Port | **3010** (3000 = ytconvert, 8095 = shopeevid, 9000/9443 = portainer, 12300 = webmin, 3306 = mariadb) |
| Node | 24.21.0 host; image `node:24-slim` |
| ffmpeg | host 6.1.1; image Debian 12 punya 5.x — pasang eksplisit di Dockerfile |
| yt-dlp | 2026.12.06 (container ytconvert) — bundling-nya direuse |
| Disk | 25 GB total, **9,3 GB free** → kuota lunak 8 GB |
| Audio | MP3 320k CBR default → ≈830 lagu dalam kuota |

---

## 2. Container (aktual)

```yaml
services:
  playfy:
    build: .
    image: playfy:latest
    container_name: playfy
    network_mode: host          # wajib di LXC ini
    restart: unless-stopped
    env_file: [.env]
    volumes:
      - ./storage:/app/storage
      - ./data:/app/data
      - ./logs:/app/logs
      - ./.env:/app/.env:ro
      - ./bin:/app/bin:ro       # yt-dlp bisa di-update dari host tanpa rebuild
    healthcheck:
      test: ["CMD-SHELL", "node -e \"fetch('http://127.0.0.1:3010/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\""]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 20s
```

Tidak perlu `environment:` — `env_file` + mount `.env` sudah dibaca `config.ts`;
`DATA_DIR`/`DB_PATH` default mengarah ke `/app/storage` dan `/app/data`.
Healthcheck memakai `node -e fetch` karena image tidak memasang `curl`.

---

## 3. `.env`

```env
PORT=3010
HOST=0.0.0.0

# admin (satu akun) — DIGENERATE saat P0, ganti kapan saja via SFTP
AUTH_USER=admin
AUTH_PASSWORD=              # password acak 16+ char dari P0 (plaintext, pola shopeevid)
AUTH_PASSWORD_HASH=         # alternatif: scrypt dari scripts/hash-password.js
SESSION_SECRET=             # 32+ byte hex, tanda tangan cookie
CAPTCHA_SECRET=             # 32+ byte hex, tanda tangan token captcha
CAPTCHA_TTL_SECONDS=300

# storage
DATA_DIR=./storage
DB_PATH=./data/playfy.db
QUOTA_GB=8
AUDIO_BITRATE=320           # 128/192/256/320/V0
MAX_TRACK_MINUTES=120        # 15 = lagu biasa; 120 untuk mix/DJ set panjang (cek kuota)

# akses
REQUIRE_AUTH_FOR_READ=0     # 0 = LAN boleh dengar tanpa login; 1 = semua read wajib admin

# jobs
MAX_CONCURRENT_JOBS=2

# --- binaries ---
YTDLP_PATH=./bin/yt-dlp
FFMPEG_PATH=ffmpeg
YTDLP_COOKIES_FILE=
```

`bin/yt-dlp` di server ini disalin dari image container `ytconvert`
(`docker cp ytconvert:/usr/local/bin/yt-dlp ./bin/yt-dlp`) — versi 2026.12.06 yang sudah
terbukti lolos anti-bot dari IP server ini. Mesin baru: `bash scripts/setup-ytdlp.sh`.

`chmod 600 .env`, masuk `.gitignore`. Jangan pernah paste nilai secret ke chat.

---

## 4. Langkah Deploy (sudah dijalankan)

```bash
cd /root/playfy
cp .env.example .env && nano .env          # AUTH_USER, password/hash, 2 secret
docker compose up -d --build
docker ps --filter name=playfy             # harus healthy
curl -fsS localhost:3010/api/health | jq
```

Hasil nyata:
```
docker build        → image playfy:latest 1,21 GB
docker compose up   → Up (healthy) di :3010
health              → {"ok":true,"db":"ok","ytdlp":"2026.12.06","ffmpeg":"5.1.9"}
restart             → healthy lagi, 5 track utuh
Range 1000000-…     → 206 Partial Content
```

Akses LAN: `http://192.168.88.92:3010` → halaman dengar; `/admin` → login.

---

## 5. Update

```bash
git pull && docker compose up -d --build
```
- Update yt-dlp: tombol di admin (`POST /api/maintenance/update-ytdlp`) atau
  `docker exec playfy /usr/local/bin/yt-dlp -U`. Bila binary read-only → rebuild image.
- Edit `.env` → `docker compose up -d` (recreate, bukan `restart`) agar env terbaca ulang.

---

## 6. Backup & Restore

`scripts/backup.sh` (sudah diuji):
```bash
./scripts/backup.sh
# → data/backup/playfy-<stamp>.db + .manifest, retensi 14 hari
```
- Snapshot konsisten lewat `VACUUM INTO` (tanpa `sqlite3` CLI, pakai `node:sqlite`).
- **File audio tidak di-backup** (bisa re-ingest dari `source_url`; hemat 8 GB).
  Kalau mau, `rsync storage/library/audio` ke NAS.
- Cron harian 03:00:
  ```
  0 3 * * * /root/playfy/scripts/backup.sh >> /root/playfy/logs/backup.log 2>&1
  ```

Restore:
```bash
docker compose down
cp data/backup/playfy-<stamp>.db data/playfy.db
docker compose up -d
# file yang tidak ada → status=missing saat reconcile
```

---

## 7. Tunnel Cloudflare (diurus user, di luar scope build)

- User menyiapkan sendiri nanti: `play.<domain>` → `http://localhost:3010`.
- Saat tunnel aktif, set `REQUIRE_AUTH_FOR_READ=1` dan pastikan HTTPS sehingga cookie
  boleh `Secure`. Login captcha + rate limit 5/15 menit tetap berlaku.
- App tidak perlu diubah: tidak ada asumsi host/domain di kode (cookie `Path=/`, origin relatif).

---

## 8. Troubleshooting

| Gejala | Sebab / solusi |
| --- | --- |
| Container baru gagal start: `unable to apply cgroup configuration` / `Launch helper exited with unknown return code 1` | systemd/docker di LXC butuh re-exec setelah upgrade: `systemctl daemon-reexec` lalu `docker compose up -d` (terbukti 2026-12-15; container lama tetap jalan) |
| Container tak bisa diakses | bridge network LXC rusak → `network_mode: host` |
| Login selalu `CAPTCHA_INVALID` | jam server meleset (TTL 5 menit), `CAPTCHA_SECRET` berubah antar restart, atau jawaban bukan 5 huruf alfabet; refresh captcha |
| `Sign in to confirm you're not a bot` | butuh `YTDLP_COOKIES_FILE` / update yt-dlp; jangan retry loop |
| Bitrate hasil 128k, bukan 320k | source YouTube memang rendah; cek `ffprobe bit_rate` dan log yt-dlp `--audio-quality` |
| Seek tidak jalan di iOS | `Content-Length` chunk salah / tanpa `Content-Range` / tanpa `Accept-Ranges` |
| Disk penuh mendadak | orphan dari job crash → reconcile, cek `storage/tmp` |
| `.env` diubah tapi tak berefek | `restart` tidak reload env → `up -d` (recreate) |
| Port 3010 tidak listen | `ss -ltnp | grep 3010`; cek konflik setelah reboot |
| ffprobe tidak ada di image | pasang `ffmpeg` di Dockerfile (ffprobe ikut) |
