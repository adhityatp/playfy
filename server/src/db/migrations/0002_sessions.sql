-- Server-side session registry so logout can actually revoke a cookie.
CREATE TABLE IF NOT EXISTS sessions (
  jti        TEXT PRIMARY KEY,
  user       TEXT NOT NULL,
  exp        INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(exp);
