import { create } from "zustand";
import type { Track } from "../../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { useToasts } from "./toast";

interface FavoriteStore {
  map: Record<string, boolean>;
  seed: (tracks: Track[]) => void;
  isFavorite: (track: Track) => boolean;
  toggle: (track: Track) => Promise<void>;
}

export const useFavorites = create<FavoriteStore>((set, get) => ({
  map: {},
  seed: (tracks) => {
    const patch: Record<string, boolean> = {};
    for (const track of tracks) patch[track.id] = track.favorite;
    set({ map: { ...get().map, ...patch } });
  },
  isFavorite: (track) => get().map[track.id] ?? track.favorite,
  toggle: async (track) => {
    const next = !(get().map[track.id] ?? track.favorite);
    set({ map: { ...get().map, [track.id]: next } });
    try {
      const result = await api.setFavorite(track.id, next);
      set({ map: { ...get().map, [track.id]: result.favorite } });
    } catch (error) {
      set({ map: { ...get().map, [track.id]: !next } });
      const message =
        error instanceof ApiClientError && error.status === 401
          ? "Login admin dulu untuk menyimpan favorit."
          : error instanceof Error
            ? error.message
            : "Gagal menyimpan favorit.";
      useToasts.getState().push(message, "error");
    }
  },
}));
