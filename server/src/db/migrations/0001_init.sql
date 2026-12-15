-- Playfy initial schema (P0)
-- Conventions: id TEXT (nanoid-like), timestamps epoch ms (INTEGER), booleans 0/1.

CREATE TABLE IF NOT EXISTS tracks (
  id            TEXT PRIMARY KEY,
  youtube_id    TEXT,
  title         TEXT NOT NULL,
  artist        TEXT,
  artist_key    TEXT NOT NULL DEFAULT '',
  album         TEXT,
  year          INTEGER,
  duration_ms   INTEGER NOT NULL DEFAULT 0,
  bitrate_kbps  INTEGER NOT NULL DEFAULT 320,
  size_bytes    INTEGER NOT NULL DEFAULT 0,
  file_path     TEXT NOT NULL,
  cover_path    TEXT,
  peaks_path    TEXT,
  source_kind   TEXT NOT NULL DEFAULT 'youtube' CHECK (source_kind IN ('youtube','upload')),
  source_url    TEXT,
  favorite      INTEGER NOT NULL DEFAULT 0,
  play_count    INTEGER NOT NULL DEFAULT 0,
  last_played_at INTEGER,
  status        TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','missing','deleting')),
  added_at      INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracks_youtube
  ON tracks(youtube_id) WHERE youtube_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tracks_added       ON tracks(added_at DESC);
CREATE INDEX IF NOT EXISTS idx_tracks_artist_key  ON tracks(artist_key, title);
CREATE INDEX IF NOT EXISTS idx_tracks_artist      ON tracks(artist, title);
CREATE INDEX IF NOT EXISTS idx_tracks_fav         ON tracks(favorite) WHERE favorite = 1;
CREATE INDEX IF NOT EXISTS idx_tracks_last        ON tracks(last_played_at DESC);

CREATE TABLE IF NOT EXISTS groups (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT,
  cover_track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_name ON groups(lower(name));

CREATE TABLE IF NOT EXISTS group_tracks (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_group_tracks_order ON group_tracks(group_id, position);

CREATE TABLE IF NOT EXISTS plays (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id  TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  played_at INTEGER NOT NULL,
  ms_played INTEGER NOT NULL DEFAULT 0,
  context   TEXT
);

CREATE INDEX IF NOT EXISTS idx_plays_time  ON plays(played_at DESC);
CREATE INDEX IF NOT EXISTS idx_plays_track ON plays(track_id, played_at DESC);

CREATE TABLE IF NOT EXISTS jobs (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('youtube','upload','reconcile')),
  status     TEXT NOT NULL CHECK (status IN ('queued','running','ready','error','interrupted','canceled')),
  progress   INTEGER NOT NULL DEFAULT 0,
  message    TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  track_id   TEXT,
  error      TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_status  ON jobs(status);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('quota_gb', '8'),
  ('audio_bitrate', '320'),
  ('max_track_minutes', '15'),
  ('require_auth_for_read', '0'),
  ('theme', 'dark');

CREATE VIRTUAL TABLE IF NOT EXISTS tracks_fts USING fts5(
  title, artist, album,
  content='tracks',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS tracks_ai AFTER INSERT ON tracks BEGIN
  INSERT INTO tracks_fts(rowid, title, artist, album)
  VALUES (new.rowid, new.title, new.artist, new.album);
END;

CREATE TRIGGER IF NOT EXISTS tracks_ad AFTER DELETE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artist, album)
  VALUES ('delete', old.rowid, old.title, old.artist, old.album);
END;

CREATE TRIGGER IF NOT EXISTS tracks_au AFTER UPDATE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artist, album)
  VALUES ('delete', old.rowid, old.title, old.artist, old.album);
  INSERT INTO tracks_fts(rowid, title, artist, album)
  VALUES (new.rowid, new.title, new.artist, new.album);
END;
