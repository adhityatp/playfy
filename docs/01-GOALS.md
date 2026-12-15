# Goals — Playfy

Menjawab "untuk apa" dan "kapan dianggap berhasil". PRD menjawab "apa yang dibangun".

---

## 1. North Star

> Link YouTube masuk dari menu admin → MP3 320k tersimpan permanen → lagu otomatis
> terkelompok per artis → diputar dari HP di rumah tanpa buffering YouTube.

Metrik utama: **berapa banyak lagu dari library sendiri yang benar-benar didengar**,
bukan jumlah fitur.

---

## 2. Primary Goals

### G1 — Ingest sekali tempel, jalan sendiri
- Admin tempel 1..10 link → submit → selesai di background, boleh tutup tab.
- Target: lagu 4 menit siap ≤ 90 detik; sukses ≥ 95% video publik normal.
- Gagal jelas sebabnya (privat, age-restricted, bot check, URL salah) + tombol retry.
- Bukti: 10 URL berbeda → ≥ 9 file valid, durasi ±1 s vs metadata, tmp bersih.

### G2 — Library permanen & rapi
- 800+ track @320k tanpa degradasi list/search (< 100 ms).
- Metadata wajib: title, artist, durasi, bitrate, ukuran.
- Tanpa duplikat (`youtube_id` UNIQUE) dan tanpa orphan (reconcile).
- Bukti: `/api/stats` melaporkan tracks, missing, orphans, disk used/free.

### G3 — Auto grouping artis yang benar
- ≥ 90% lagu uji masuk artis yang benar tanpa intervensi.
- Rename & merge artis (mis. "QueenVEVO" → "Queen") tanpa kehilangan track.
- Halaman artis: jumlah lagu, total durasi, cover terbaru, Play all / Shuffle.
- Bukti: 10 lagu dari 4 artis → 4 halaman artis dengan isi tepat.

### G4 — Grup manual yang fleksibel
- Pilih N track di library → "Buat grup" / "Tambah ke grup" (bulk).
- Reorder persist setelah restart; grup boleh lintas artis.
- Hapus grup ≠ hapus lagu; track di dalam grup tetap di library.
- Bukti: grup 12 track → reorder → restart container → urutan identik.

### G5 — Playback yang terasa seperti aplikasi musik
- Start < 500 ms (LAN), seek < 300 ms, auto-advance tanpa klik.
- Queue, shuffle, repeat, volume, posisi bertahan setelah reload.
- Bukti: sesi 60 menit nonstop, 0 error audio, reload → state pulih.

### G6 — Aman tanpa merepotkan
- Username+password+captcha; write endpoint hanya admin.
- Perangkat LAN bisa langsung dengar (read-only) tanpa login; bisa dikunci via env.
- Nol request keluar saat playback (privasi, tidak bergantung internet).
- Bukti: tanpa cookie → POST ingest 401; 5 login gagal → 429; DevTools network
  saat play hanya ke server sendiri.

### G7 — Operasional & disk
- 1 container, 1 port, 1 file DB, 1 folder storage; backup = cp.
- Kuota 8 GB dengan meter: 320k ≈ 830 lagu, V0 ≈ 1.100 lagu.
- Restart aman; job terputus ditandai, bukan hilang.
- Bukti: `docker compose down/up` → total track sama; meter storage akurat.

---

## 3. Secondary (setelah MVP)

- S1 PWA installable + kontrol lock screen (Media Session artwork).
- S2 Upload file audio manual (lagu yang tidak ada di YouTube).
- S3 Statistik dengar: top artis, jam per bulan.
- S4 Purge otomatis: track tidak diputar > N hari.
- S5 Batch import playlist YouTube (maks 25) — hati-hati rate limit & anti-bot.
- S6 Backup harian DB + manifest (audio tidak di-backup; bisa re-ingest dari source_url).

---

## 4. Non-Goals

| Bukan tujuan | Alasan |
| --- | --- |
| Multi-user / sharing publik / monetisasi | Beban auth, kuota, risiko hukum naik drastis |
| Klaim "320k lebih bagus dari source" | Source YouTube maks ~160 kbps; 320k hanya lebih besar |
| Aplikasi native Android/iOS | PWA cukup untuk playback + lock screen |
| Rekomendasi berbasis ML | Tidak sepadan untuk 1 pengguna; shuffle by artist cukup |
| Sinkronisasi realtime antar device | Cukup state per device (localStorage) |
| Trim/waveform editor, lirik, EQ | Tidak dipakai (keputusan user: no trim) |
| Distribusi ulang musik | Melanggar ToS/hak cipta; ini pemakaian pribadi |

---

## 5. Definisi "Selesai" (MVP)

- [ ] Login admin dengan username+password+captcha; 5 gagal → cooldown 15 menit.
- [ ] Submit 3 bentuk URL (watch, youtu.be, shorts) → 3 MP3 320k valid di library.
- [ ] Duplikat ditolak (409) tanpa file kedua.
- [ ] Artis otomatis terbentuk; rename/merge artis bekerja.
- [ ] Grup manual dari selection, reorder, persist setelah restart.
- [ ] Player: play/pause/next/prev/seek/volume/shuffle/repeat; posisi pulih setelah reload.
- [ ] Range 206 terverifikasi; seek ke tengah file berhasil.
- [ ] Search menemukan judul/artis/album < 100 ms.
- [ ] Hapus track membersihkan file audio + cover + peaks, tanpa orphan.
- [ ] Restart aman (katalog utuh, job interrupted terlihat + bisa retry).
- [ ] Mobile 360 px lolos checklist visual.
- [ ] `/api/health` 200, container healthy, meter storage akurat.
- [ ] README: install, backup, restore, tambah track, troubleshooting.
