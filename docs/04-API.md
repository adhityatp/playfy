# API Contract — Playfy v1.1

Base: `http://192.168.88.92:3010` (LAN). Tunnel CF (nanti) memakai origin yang sama.
JSON `application/json; charset=utf-8`; pengecualian: stream/cover (binary), upload (multipart), SSE (text/event-stream).

**Scope akses**
- Publik: `GET /api/health`, `GET|POST /api/auth/*`.
- Read terbuka di LAN: `GET /api/tracks*`, `/api/artists*`, `/api/groups*`, `/api/history`,
  `/api/stats`. Bila `require_auth_for_read=1` → semua read wajib sesi admin.
- Admin (write): `/api/ingest/*`, `PATCH|DELETE /api/tracks/*`, `POST|PATCH|DELETE /api/groups/*`,
  `PATCH /api/settings`, `POST /api/maintenance/*`, `DELETE /api/jobs/:id`.

Error: `{ "error": "Pesan manusiawi.", "code": "CODE" }` — 400/401/403/404/409/413/429/500.

---

## 1. Auth (username + password + captcha)

### GET /api/auth/captcha
```json
{ "captchaId": "c_9f3a...", "svg": "<svg …>…</svg>", "expiresInSec": 300 }
```
`svg` adalah gambar **5 huruf alfabet besar** (tanpa angka; huruf ambigu O/0/I/1 tidak
dipakai) + noise. Jawaban tidak ada di payload: disimpan server-side dalam token bertanda
tangan (`captchaId`), TTL 5 menit, sekali pakai.

### POST /api/auth/login
```json
{ "username": "admin", "password": "…", "captchaId": "c_9f3a...", "captchaAnswer": "QKMZB" }
→ 200 { "ok": true, "user": "admin" }
```
- Captcha salah/kedaluwarsa → 400 `CAPTCHA_INVALID` (+ `captchaId` baru disarankan).
- Username/password salah → 401 `INVALID_CREDENTIALS`.
- 5 kegagalan / 15 menit / IP → 429 `TOO_MANY_ATTEMPTS` (+ `retryAfterSec`).
- Sukses → cookie `playfy_session` (HMAC signed payload `{user, exp}`):
  `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` (+ `Secure` bila HTTPS).
- Password dibandingkan timing-safe terhadap `AUTH_PASSWORD_HASH` (scrypt/argon2id) di `.env`.

### POST /api/auth/logout → 204 (hapus cookie)
### GET /api/auth/me → `{ "authenticated": true, "user": "admin", "expiresAt": 1765… }`

`GET /api/auth/me` mengembalikan `authenticated: false` (200) bila tidak ada sesi,
sehingga frontend tidak memicu error loop.

---

## 2. Tracks (read terbuka, write admin)

### GET /api/tracks
Query: `q?`, `sort=added|title|artist|album|year|duration|size|plays|played|status` (default `added`),
`order=asc|desc` (default mengikuti kolom), `artist` (artist_key), `favorite=0|1`,
`status=ready|missing`, `limit=50` (max 200), `offset=0`.

```json
{ "items": [{
    "id": "V1StGXR8Z5jdHi6B",
    "title": "Bohemian Rhapsody",
    "artist": "Queen", "artistKey": "queen",
    "album": null, "year": 1975,
    "durationMs": 354000, "bitrateKbps": 320, "sizeBytes": 14160000,
    "favorite": false, "playCount": 12, "lastPlayedAt": 1765000000000,
    "addedAt": 1764900000000, "status": "ready", "hasCover": true,
    "youtubeId": "fJ9rUzIMcZQ"
  }],
  "total": 830, "limit": 50, "offset": 0 }
```

### GET /api/tracks/:id → track tunggal | 404 `TRACK_NOT_FOUND`
### PATCH /api/tracks/:id  (admin)
```json
{ "title?": "…", "artist?": "…", "album?": "…", "year?": 1999, "bitrate?": 320 }
```
Rename `artist` otomatis menghitung ulang `artist_key` (track pindah grup artis).
Update `updated_at` + FTS trigger. Nama file tidak berubah.

### DELETE /api/tracks/:id  (admin) → 204
`status='deleting'` → hapus audio+cover+peaks → hapus row (cascade `group_tracks`, `plays`).
Gagal hapus file → 500 + row tetap `deleting` (muncul di admin untuk dibersihkan).

### GET /api/tracks/:id/stream
```
200/206 · Accept-Ranges: bytes · Content-Type: audio/mpeg
Content-Length: <panjang chunk>
Content-Range: bytes 0-1023/14160000   (saat 206)
Cache-Control: private, max-age=31536000, immutable
ETag: "<id>-<sizeBytes>" · Last-Modified: <added_at>
```
- `Range: bytes=start-end` (single range; multi-range → 200 penuh).
- `end >= size` → clamp; `start > size` → 416 + `Content-Range: bytes */size`.
- HEAD: header sama, tanpa body.
- `Content-Length` = chunk, **bukan** ukuran penuh (penyebab iOS gagal seek).
- Abort: `destroy()` stream saat `req` close.
- `status != 'ready'` → 409 `TRACK_UNAVAILABLE`.

### GET /api/tracks/:id/download
`Content-Disposition: attachment; filename="Artist - Title.mp3"` (sanitized).

### GET /api/tracks/:id/cover → `200 image/jpeg` (400px), 404 bila tidak ada
### GET /api/tracks/:id/peaks → `{ "version":1, "bins":800, "peaks":[0.12,…] }` (opsional di UI)
### PUT /api/tracks/:id/favorite  (admin) → `{ "favorite": true }`

---

## 3. Artists — auto grouping (read)

### GET /api/artists?sort=name|tracks|recent&limit=200
```json
[{ "key": "queen", "name": "Queen", "trackCount": 24,
   "totalDurationMs": 8640000, "coverTrackId": "V1StG…", "lastAddedAt": 1765… }]
```
Agregasi `GROUP BY artist_key` (bukan tabel artis).

### GET /api/artists/:key/tracks?sort&limit&offset → list track (sama seperti /tracks)
### GET /api/artists/:key → objek artis + 10 track terbaru (untuk header halaman)
### PATCH /api/artists/:key  (admin) — rename / merge
```json
{ "name": "Queen" }                               // rename display + artist_key baru
{ "mergeInto": "queen" }                          // pindahkan semua track ke artist_key lain
→ { "updatedTracks": 24, "artistKey": "queen" }
```
Merge = satu transaksi: `UPDATE tracks SET artist=?, artist_key=? WHERE artist_key=?`,
cegah duplikat `youtube_id` tidak relevan di sini (track tetap unik).

---

## 4. Groups — grup manual (read terbuka, write admin)

```
GET    /api/groups                    → [{id,name,description,trackCount,coverTrackId,updatedAt}]
POST   /api/groups                    {name, description?} → 201 {id,…}          admin
GET    /api/groups/:id                → grup + tracks (urut position)
PATCH  /api/groups/:id                {name?, description?, coverTrackId?}        admin
DELETE /api/groups/:id                → 204 (track tetap ada)                     admin
POST   /api/groups/:id/tracks         {trackIds: ["…","…"]} → {added, skipped}    admin
DELETE /api/groups/:id/tracks/:trackId                                            admin
PATCH  /api/groups/:id/order          {trackIds: ["…"]} → {ok:true}              admin
```
- Bulk add: idempoten (`INSERT OR IGNORE`), `position` = max+1.
- Reorder: semua `position` ditulis ulang 0..n-1 dalam satu transaksi.
- `groups` tidak menyimpan track yang sudah dihapus (cascade).

---

## 5. Ingest (admin)

### POST /api/ingest/youtube
```json
{ "urls": ["https://youtu.be/fJ9rUzIMcZQ", "https://www.youtube.com/watch?v=…"],
  "bitrate": 320 }
→ 202 { "jobs": [ {"jobId":"aBcD…","url":"…","status":"queued"} ],
         "rejected": [ {"url":"…","code":"PLAYLIST_NOT_SUPPORTED","error":"…"} ] }
```
- Maks 10 URL per submit; tiap URL divalidasi host+path (watch/shorts/youtu.be).
- Playlist (`list=`) → ditolak di MVP (`PLAYLIST_NOT_SUPPORTED`).
- Duplikat `youtube_id` → `rejected` `ALREADY_IN_LIBRARY` + `trackId` (bukan job).
- Kuota tidak cukup → `rejected` `QUOTA_EXCEEDED`.
- Rate limit 20 req/menit/IP.

### POST /api/ingest/upload  (fase lanjut, bukan MVP)
`multipart/form-data`: `file` mp3/wav/m4a/flac/ogg ≤ 100 MB → 202 `{jobId}`.

### GET /api/jobs/:id
```json
{ "id":"…", "kind":"youtube", "status":"running", "progress":62,
  "message":"Mengunduh audio 62%", "sourceUrl":"…", "trackId":null, "error":null,
  "createdAt":1765…, "updatedAt":1765… }
```
Status: `queued|running|ready|error|interrupted|canceled`.

### GET /api/jobs/:id/events  (SSE)
```
event: progress
data: {"progress":62,"message":"Mengunduh audio 62%","status":"running"}

event: done
data: {"status":"ready","trackId":"V1StGXR8Z5jdHi6B","artistKey":"queen"}

event: failed
data: {"status":"error","error":"Video ini privat dan tidak dapat diunduh."}
```
Heartbeat `: ping` 15 s. Client menutup EventSource setelah `done`/`failed`.
Fallback polling `GET /api/jobs/:id` tiap 1,5 s bila SSE gagal.

### GET /api/jobs?active=1 → job `queued|running`
### GET /api/jobs?limit=20 → job terbaru. UI hanya menampilkan job aktif + job selesai/gagal
yang berumur < **10 menit** (`JOB_LOG_TTL_MS`); baris lama tetap tersimpan di DB.
### DELETE /api/jobs/:id  (admin) → cancel (SIGTERM anak + cleanup tmp) → 204

---

## 6. History, Stats, Settings

### POST /api/history
```json
{ "trackId":"…", "msPlayed":42000, "context":"group:abc123" } → 204
```
Rate limit 60/menit/IP. `play_count`/`last_played_at` diupdate di transaksi sama.

### GET /api/history?limit=50
`?recent=1` → daftar track unik terakhir diputar (dipakai Home "Baru diputar").

### GET /api/stats
```json
{ "tracks": 830, "artists": 121, "groups": 6, "missing": 0, "orphans": 0,
  "diskUsedBytes": 7123456789, "diskFreeBytes": 9988776655,
  "quotaBytes": 8589934592, "quotaPercent": 83,
  "totalDurationMs": 199200000, "playsLast7d": 342,
  "versions": {"ytdlp":"2026.12.06","ffmpeg":"6.1.1","node":"24.21.0"} }
```

### GET /api/health  (publik)
```json
{ "ok": true, "uptimeSec": 12345, "db": "ok",
  "ytdlp": "2026.12.06", "ffmpeg": "6.1.1", "diskFreeBytes": 9988776655 }
```
Dipakai healthcheck Docker: `curl -fsS http://127.0.0.1:3010/api/health`.

### GET /api/settings → `{quotaGb, audioBitrate, maxTrackMinutes, requireAuthForRead, theme}`
### PATCH /api/settings (admin) — validasi range (quota 1–9, bitrate ∈ {128,192,256,320,V0})
### POST /api/maintenance/reconcile (admin) → `{missing, orphans, freedBytes}`
### POST /api/maintenance/update-ytdlp (admin) → `{ok, version}` (spawn self-update)

---

## 7. Konvensi Client

- `api.ts`: satu wrapper `request<T>()`; 401 pada endpoint admin → buka modal login admin,
  bukan redirect paksa (frontend dengar tetap jalan).
- Mutasi wajib header `X-Requested-With: playfy` (CSRF guard).
- Cover cache-busting: `?v=<updated_at>`.
- Timestamp = epoch ms (integer), format `id-ID` di client.
- Player memakai `<audio src="/api/tracks/:id/stream">`; `audio.preload = "metadata"`.

---

## 8. Verifikasi (acceptance)

```bash
# captcha + login
CAP=$(curl -s localhost:3010/api/auth/captcha | jq -r .captchaId)
# (baca SVG/base64 untuk jawaban saat test manual; di test otomatis pakai secret test-only)
curl -c /tmp/c.txt -X POST localhost:3010/api/auth/login \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"***\",\"captchaId\":\"$CAP\",\"captchaAnswer\":\"XXXXX\"}"

# ingest batch
curl -s -b /tmp/c.txt -X POST localhost:3010/api/ingest/youtube \
  -H 'Content-Type: application/json' \
  -d '{"urls":["https://youtu.be/fJ9rUzIMcZQ"],"bitrate":320}' | jq

# range check (206 + Content-Range)
curl -s -b /tmp/c.txt -D- -o /dev/null -H 'Range: bytes=1000000-1000999' \
  localhost:3010/api/tracks/<id>/stream

# seek 60 detik
ffplay -ss 60 "http://localhost:3010/api/tracks/<id>/stream"

# grouping
curl -s localhost:3010/api/artists | jq '.[0]'
curl -s -b /tmp/c.txt -X POST localhost:3010/api/groups/abc123/tracks \
  -H 'Content-Type: application/json' -H 'X-Requested-With: playfy' \
  -d '{"trackIds":["<id1>","<id2>"]}'
```
