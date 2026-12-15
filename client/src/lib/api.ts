import type {
  Artist,
  ArtistDetail,
  AuthState,
  Captcha,
  Group,
  GroupDetail,
  Health,
  HistoryItem,
  Job,
  MaintenanceResult,
  Stats,
  Track,
} from "../../../shared/types";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "ERROR") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(method === "GET" ? {} : { "X-Requested-With": "playfy" }),
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };

  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin", ...init, headers });
  } catch {
    throw new ApiClientError("Tidak bisa menghubungi server.", 0, "NETWORK");
  }

  if (!response.ok) {
    let message = `Permintaan gagal (${response.status}).`;
    let code = "ERROR";
    try {
      const body = (await response.json()) as { error?: string; code?: string };
      if (body.error) message = body.error;
      if (body.code) code = body.code;
    } catch {
      // keep generic message
    }
    throw new ApiClientError(message, response.status, code);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface LoginPayload {
  username: string;
  password: string;
  captchaId: string;
  captchaAnswer: string;
}

export interface TrackQuery {
  q?: string;
  sort?: string;
  order?: "asc" | "desc";
  artist?: string;
  favorite?: boolean;
  limit?: number;
  offset?: number;
}

function trackQueryString(params: TrackQuery): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.sort) search.set("sort", params.sort);
  if (params.order) search.set("order", params.order);
  if (params.artist) search.set("artist", params.artist);
  if (params.favorite) search.set("favorite", "1");
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.offset !== undefined) search.set("offset", String(params.offset));
  return search.toString();
}

export const api = {
  health: () => request<Health>("/api/health"),
  stats: () => request<Stats>("/api/stats"),
  me: () => request<AuthState>("/api/auth/me"),
  captcha: () => request<Captcha>("/api/auth/captcha"),
  login: (payload: LoginPayload) =>
    request<{ ok: boolean; user: string; expiresAt: number }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  tracks: (params: TrackQuery = {}) => {
    const suffix = trackQueryString(params);
    return request<{ items: Track[]; total: number; limit: number; offset: number }>(
      `/api/tracks${suffix ? `?${suffix}` : ""}`,
    );
  },
  track: (id: string) => request<Track>(`/api/tracks/${id}`),
  trackStreamUrl: (id: string) => `/api/tracks/${id}/stream`,
  trackCoverUrl: (id: string, version?: number) =>
    `/api/tracks/${id}/cover${version ? `?v=${version}` : ""}`,
  trackDownloadUrl: (id: string) => `/api/tracks/${id}/download`,
  patchTrack: (
    id: string,
    patch: { title?: string; artist?: string; album?: string | null; year?: number | null },
  ) => request<Track>(`/api/tracks/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteTrack: (id: string) => request<void>(`/api/tracks/${id}`, { method: "DELETE" }),
  setFavorite: (id: string, favorite: boolean) =>
    request<{ favorite: boolean }>(`/api/tracks/${id}/favorite`, {
      method: "PUT",
      body: JSON.stringify({ favorite }),
    }),

  artists: (sort: "name" | "tracks" | "recent" = "name") =>
    request<{ items: Artist[]; total: number }>(`/api/artists?sort=${sort}&limit=300`),
  artist: (key: string) => request<ArtistDetail>(`/api/artists/${encodeURIComponent(key)}`),
  artistTracks: (key: string, params: { sort?: string; limit?: number; offset?: number } = {}) => {
    const search = new URLSearchParams();
    if (params.sort) search.set("sort", params.sort);
    if (params.limit !== undefined) search.set("limit", String(params.limit));
    if (params.offset !== undefined) search.set("offset", String(params.offset));
    const suffix = search.toString();
    return request<{ items: Track[]; total: number }>(
      `/api/artists/${encodeURIComponent(key)}/tracks${suffix ? `?${suffix}` : ""}`,
    );
  },
  renameArtist: (key: string, name: string) =>
    request<{ updatedTracks: number; artistKey: string }>(`/api/artists/${encodeURIComponent(key)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  mergeArtist: (key: string, mergeInto: string) =>
    request<{ updatedTracks: number; artistKey: string }>(`/api/artists/${encodeURIComponent(key)}`, {
      method: "PATCH",
      body: JSON.stringify({ mergeInto }),
    }),

  groups: () => request<Group[]>("/api/groups"),
  group: (id: string) => request<GroupDetail>(`/api/groups/${id}`),
  createGroup: (name: string, description?: string) =>
    request<Group>("/api/groups", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    }),
  updateGroup: (id: string, patch: { name?: string; description?: string | null }) =>
    request<Group>(`/api/groups/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteGroup: (id: string) => request<void>(`/api/groups/${id}`, { method: "DELETE" }),
  addGroupTracks: (id: string, trackIds: string[]) =>
    request<{ added: number; skipped: number }>(`/api/groups/${id}/tracks`, {
      method: "POST",
      body: JSON.stringify({ trackIds }),
    }),
  removeGroupTrack: (id: string, trackId: string) =>
    request<void>(`/api/groups/${id}/tracks/${trackId}`, { method: "DELETE" }),
  reorderGroup: (id: string, trackIds: string[]) =>
    request<{ ok: boolean }>(`/api/groups/${id}/order`, {
      method: "PATCH",
      body: JSON.stringify({ trackIds }),
    }),

  recordPlay: (trackId: string, msPlayed: number, context?: string) =>
    request<void>("/api/history", {
      method: "POST",
      body: JSON.stringify({ trackId, msPlayed, context }),
    }),
  history: (limit = 50) => request<{ items: HistoryItem[] }>(`/api/history?limit=${limit}`),
  recentlyPlayed: (limit = 8) =>
    request<{ items: Track[] }>(`/api/history?recent=1&limit=${limit}`),

  reconcile: () =>
    request<MaintenanceResult>("/api/maintenance/reconcile", { method: "POST" }),

  jobs: (limit = 20) => request<{ items: Job[] }>(`/api/jobs?limit=${limit}`),
  job: (id: string) => request<Job>(`/api/jobs/${id}`),
  cancelJob: (id: string) => request<void>(`/api/jobs/${id}`, { method: "DELETE" }),

  ingest: (urls: string[], bitrate: string | number) =>
    request<{
      jobs: Array<{ jobId: string; url: string; videoId: string; status: string }>;
      rejected: Array<{ url: string; code: string; error: string }>;
      bitrate: string;
    }>("/api/ingest/youtube", {
      method: "POST",
      body: JSON.stringify({ urls, bitrate }),
    }),
};
