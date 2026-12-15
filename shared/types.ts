export type JobStatus =
  | "queued"
  | "running"
  | "ready"
  | "error"
  | "interrupted"
  | "canceled";

export type JobKind = "youtube" | "upload" | "reconcile";

export type TrackStatus = "ready" | "missing" | "deleting";

export interface Track {
  id: string;
  youtubeId: string | null;
  title: string;
  artist: string | null;
  artistKey: string;
  album: string | null;
  year: number | null;
  durationMs: number;
  bitrateKbps: number;
  sizeBytes: number;
  favorite: boolean;
  playCount: number;
  lastPlayedAt: number | null;
  addedAt: number;
  updatedAt: number;
  status: TrackStatus;
  hasCover: boolean;
  sourceKind: "youtube" | "upload";
  sourceUrl: string | null;
}

export interface Artist {
  key: string;
  name: string;
  trackCount: number;
  totalDurationMs: number;
  coverTrackId: string | null;
  lastAddedAt: number;
}

export interface Group {
  id: string;
  name: string;
  description: string | null;
  trackCount: number;
  coverTrackId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ArtistDetail extends Artist {
  tracks: Track[];
}

export interface GroupDetail extends Group {
  tracks: Track[];
}

export interface HistoryItem {
  id: number;
  trackId: string;
  playedAt: number;
  msPlayed: number;
  context: string | null;
  track: Track | null;
}

export interface MaintenanceResult {
  missing: number;
  orphans: number;
  freedBytes: number;
}

export interface Job {
  id: string;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  message: string;
  sourceUrl: string | null;
  trackId: string | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ApiError {
  error: string;
  code?: string;
}

export interface AuthState {
  authenticated: boolean;
  user: string | null;
  expiresAt: number | null;
}

export interface Captcha {
  captchaId: string;
  svg: string;
  expiresInSec: number;
}

export interface Stats {
  tracks: number;
  artists: number;
  groups: number;
  missing: number;
  orphans: number;
  plays: number;
  diskUsedBytes: number;
  diskFreeBytes: number;
  quotaBytes: number;
  quotaPercent: number;
  totalDurationMs: number;
  versions: { ytdlp: string | null; ffmpeg: string | null; node: string };
}

export interface Health {
  ok: boolean;
  uptimeSec: number;
  db: "ok" | "error";
  ytdlp: string | null;
  ffmpeg: string | null;
  diskFreeBytes: number;
}
