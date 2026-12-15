import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Track } from "../../../shared/types";
import { api } from "../lib/api";
import { audio, preloader } from "../lib/audio";

export type RepeatMode = "off" | "all" | "one";

export interface PlayerState {
  queue: Track[];
  index: number;
  contextLabel: string;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  queueOpen: boolean;
  expanded: boolean;

  playNow: (tracks: Track[], startIndex?: number, label?: string) => void;
  togglePlay: () => void;
  next: (auto?: boolean) => void;
  prev: () => void;
  seek: (ms: number) => void;
  setPosition: (ms: number) => void;
  setDuration: (ms: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  enqueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeAt: (index: number) => void;
  removeTracks: (ids: string[]) => void;
  move: (from: number, to: number) => void;
  clearQueue: () => void;
  toggleQueuePanel: (open?: boolean) => void;
  toggleExpanded: (open?: boolean) => void;
  markFavorite: (id: string, favorite: boolean) => void;
  restore: () => void;
}

let loadedTrackId: string | null = null;

function ensureSource(track: Track | undefined): void {
  if (!track) {
    audio.pause();
    audio.removeAttribute("src");
    loadedTrackId = null;
    return;
  }
  if (loadedTrackId === track.id) return;
  audio.src = api.trackStreamUrl(track.id);
  loadedTrackId = track.id;
}

function syncMediaSession(track: Track | undefined): void {
  if (!("mediaSession" in navigator)) return;
  if (!track) {
    navigator.mediaSession.metadata = null;
    return;
  }
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist ?? "Unknown Artist",
    album: track.album ?? "Playfy",
    artwork: track.hasCover
      ? [{ src: api.trackCoverUrl(track.id, track.updatedAt), sizes: "400x400", type: "image/jpeg" }]
      : [],
  });
}

function randomOther(length: number, current: number): number {
  if (length <= 1) return current;
  let nextIndex = current;
  while (nextIndex === current) nextIndex = Math.floor(Math.random() * length);
  return nextIndex;
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      index: 0,
      contextLabel: "",
      isPlaying: false,
      positionMs: 0,
      durationMs: 0,
      volume: 0.85,
      muted: false,
      shuffle: false,
      repeat: "off",
      queueOpen: false,
      expanded: false,

      playNow: (tracks, startIndex = 0, label = "") => {
        const list = tracks.filter((track) => track.status === "ready");
        if (list.length === 0) return;
        const start = Math.min(Math.max(0, startIndex), list.length - 1);
        const track = list[start];
        if (!track) return;
        const sameTrack = get().queue[get().index]?.id === track.id;
        ensureSource(track);
        if (sameTrack) audio.currentTime = 0;
        set({
          queue: list,
          index: start,
          contextLabel: label,
          isPlaying: true,
          positionMs: 0,
          durationMs: track.durationMs,
        });
        void audio.play().catch(() => set({ isPlaying: false }));
        syncMediaSession(track);
      },

      togglePlay: () => {
        const state = get();
        const track = state.queue[state.index];
        if (!track) return;
        if (audio.paused) {
          ensureSource(track);
          void audio.play().catch(() => set({ isPlaying: false }));
          set({ isPlaying: true });
          syncMediaSession(track);
        } else {
          audio.pause();
          set({ isPlaying: false });
        }
      },

      next: (auto = false) => {
        const state = get();
        if (state.queue.length === 0) return;
        if (state.repeat === "one" && auto) {
          audio.currentTime = 0;
          void audio.play().catch(() => undefined);
          return;
        }
        let nextIndex = state.index + 1;
        if (nextIndex >= state.queue.length) {
          if (state.repeat === "all") {
            nextIndex = 0;
          } else if (auto) {
            audio.pause();
            set({ isPlaying: false, positionMs: state.durationMs });
            return;
          } else {
            return;
          }
        }
        if (state.shuffle && state.queue.length > 1) {
          nextIndex = randomOther(state.queue.length, state.index);
        }
        const track = state.queue[nextIndex];
        if (!track) return;
        ensureSource(track);
        audio.currentTime = 0;
        set({
          index: nextIndex,
          positionMs: 0,
          durationMs: track.durationMs,
          isPlaying: true,
        });
        void audio.play().catch(() => set({ isPlaying: false }));
        syncMediaSession(track);
      },

      prev: () => {
        const state = get();
        if (state.queue.length === 0) return;
        if (audio.currentTime > 3) {
          audio.currentTime = 0;
          set({ positionMs: 0 });
          return;
        }
        let prevIndex = state.index - 1;
        if (prevIndex < 0) {
          if (state.repeat === "all") prevIndex = state.queue.length - 1;
          else prevIndex = 0;
        }
        const track = state.queue[prevIndex];
        if (!track) return;
        ensureSource(track);
        audio.currentTime = 0;
        set({ index: prevIndex, positionMs: 0, durationMs: track.durationMs, isPlaying: true });
        void audio.play().catch(() => set({ isPlaying: false }));
        syncMediaSession(track);
      },

      seek: (ms) => {
        const state = get();
        const duration = state.durationMs || state.queue[state.index]?.durationMs || 0;
        const clamped = Math.min(Math.max(0, ms), duration || 0);
        audio.currentTime = clamped / 1000;
        set({ positionMs: clamped });
      },

      setPosition: (ms) => set({ positionMs: ms }),
      setDuration: (ms) => set({ durationMs: ms }),

      setVolume: (value) => {
        const volume = Math.min(1, Math.max(0, value));
        audio.volume = volume;
        audio.muted = false;
        set({ volume, muted: false });
      },

      toggleMute: () => {
        const muted = !get().muted;
        audio.muted = muted;
        set({ muted });
      },

      toggleShuffle: () => set({ shuffle: !get().shuffle }),

      cycleRepeat: () => {
        const order: RepeatMode[] = ["off", "all", "one"];
        const current = get().repeat;
        const nextMode = order[(order.indexOf(current) + 1) % order.length] ?? "off";
        set({ repeat: nextMode });
      },

      enqueue: (track) => {
        const state = get();
        if (state.queue.some((item) => item.id === track.id)) return;
        const queue = [...state.queue, track];
        if (state.queue.length === 0) {
          ensureSource(track);
          set({ queue, index: 0, durationMs: track.durationMs, positionMs: 0 });
          return;
        }
        set({ queue });
      },

      playNext: (track) => {
        const state = get();
        const queue = state.queue.filter((item) => item.id !== track.id);
        const insertAt = state.queue.length === 0 ? 0 : state.index + 1;
        queue.splice(insertAt, 0, track);
        const currentId = state.queue[state.index]?.id;
        const index = currentId ? queue.findIndex((item) => item.id === currentId) : 0;
        set({ queue, index: Math.max(0, index) });
      },

      removeAt: (removeIndex) => {
        const state = get();
        if (removeIndex < 0 || removeIndex >= state.queue.length) return;
        const queue = state.queue.filter((_, i) => i !== removeIndex);
        if (queue.length === 0) {
          audio.pause();
          ensureSource(undefined);
          set({ queue: [], index: 0, isPlaying: false, positionMs: 0, durationMs: 0 });
          return;
        }
        let index = state.index;
        if (removeIndex < state.index) index = state.index - 1;
        if (removeIndex === state.index) {
          const track = queue[Math.min(removeIndex, queue.length - 1)];
          index = Math.min(removeIndex, queue.length - 1);
          ensureSource(track);
          audio.currentTime = 0;
          if (state.isPlaying) void audio.play().catch(() => undefined);
          set({ queue, index, positionMs: 0, durationMs: track?.durationMs ?? 0 });
          syncMediaSession(track);
          return;
        }
        set({ queue, index });
      },

      removeTracks: (ids) => {
        const state = get();
        const removed = new Set(ids);
        if (removed.size === 0) return;
        const current = state.queue[state.index];
        const queue = state.queue.filter((track) => !removed.has(track.id));

        if (queue.length === 0) {
          audio.pause();
          ensureSource(undefined);
          preloader.removeAttribute("src");
          set({ queue: [], index: 0, isPlaying: false, positionMs: 0, durationMs: 0 });
          syncMediaSession(undefined);
          return;
        }

        if (current && removed.has(current.id)) {
          const index = Math.min(state.index, queue.length - 1);
          const track = queue[index];
          ensureSource(track);
          audio.currentTime = 0;
          if (state.isPlaying) void audio.play().catch(() => undefined);
          set({ queue, index, positionMs: 0, durationMs: track?.durationMs ?? 0 });
          syncMediaSession(track);
          return;
        }

        const index = current ? queue.findIndex((track) => track.id === current.id) : 0;
        set({ queue, index: Math.max(0, index) });
      },

      move: (from, to) => {
        const state = get();
        if (from === to) return;
        if (from < 0 || from >= state.queue.length) return;
        if (to < 0 || to >= state.queue.length) return;
        const currentId = state.queue[state.index]?.id;
        const queue = [...state.queue];
        const [moved] = queue.splice(from, 1);
        if (!moved) return;
        queue.splice(to, 0, moved);
        const index = currentId ? queue.findIndex((item) => item.id === currentId) : 0;
        set({ queue, index: Math.max(0, index) });
      },

      clearQueue: () => {
        audio.pause();
        ensureSource(undefined);
        preloader.removeAttribute("src");
        set({ queue: [], index: 0, isPlaying: false, positionMs: 0, durationMs: 0, contextLabel: "" });
        syncMediaSession(undefined);
      },

      toggleQueuePanel: (open) => set({ queueOpen: open === undefined ? !get().queueOpen : open }),
      toggleExpanded: (open) => set({ expanded: open === undefined ? !get().expanded : open }),

      markFavorite: (id, favorite) => {
        set({
          queue: get().queue.map((track) =>
            track.id === id ? { ...track, favorite } : track,
          ),
        });
      },

      /** Called once on mount: wire volume and re-arm the last track without autoplay. */
      restore: () => {
        const state = get();
        audio.volume = state.volume;
        audio.muted = state.muted;
        const track = state.queue[state.index];
        if (!track) return;
        ensureSource(track);
        const target = state.positionMs / 1000;
        const applyPosition = () => {
          if (target > 0 && Number.isFinite(audio.duration)) {
            audio.currentTime = Math.min(target, Math.max(0, audio.duration - 1));
          }
          audio.removeEventListener("loadedmetadata", applyPosition);
        };
        audio.addEventListener("loadedmetadata", applyPosition);
        syncMediaSession(track);
      },
    }),
    {
      name: "playfy-player",
      partialize: (state) => ({
        queue: state.queue,
        index: state.index,
        contextLabel: state.contextLabel,
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeat: state.repeat,
        positionMs: state.positionMs,
      }),
    },
  ),
);
