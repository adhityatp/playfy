export const BITRATES = [128, 192, 256, 320, "V0"] as const;
export type Bitrate = (typeof BITRATES)[number];

export const DEFAULT_BITRATE: Bitrate = 320;
export const MAX_URLS_PER_SUBMIT = 10;
export const SORT_KEYS = ["added", "title", "artist", "played"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILS = 5;

/** Log job selesai/gagal tetap tampil di UI selama 10 menit, lalu hilang otomatis. */
export const JOB_LOG_TTL_MS = 10 * 60 * 1000;
