import { useEffect, useRef } from "react";
import { audio, preloader } from "../lib/audio";
import { api } from "../lib/api";
import { usePlayer } from "../store/player";
import { useToasts } from "../store/toast";

/**
 * Headless component: owns the <audio> element lifecycle, keyboard shortcuts,
 * Media Session, history reporting and next-track preloading.
 */
export function PlayerHost(): null {
  const currentId = usePlayer((state) => state.queue[state.index]?.id ?? null);
  const pushToast = useToasts((state) => state.push);
  const reported = useRef<{ id: string | null; posted: boolean }>({ id: null, posted: false });
  const preloaded = useRef<string | null>(null);

  useEffect(() => {
    usePlayer.getState().restore();

    const onPlay = (): void => {
      usePlayer.setState({ isPlaying: true });
    };
    const onPause = (): void => {
      usePlayer.setState({ isPlaying: false });
    };
    const onLoaded = (): void => {
      if (Number.isFinite(audio.duration)) {
        usePlayer.setState({ durationMs: audio.duration * 1000 });
      }
    };
    const onTime = (): void => {
      const state = usePlayer.getState();
      const track = state.queue[state.index];
      usePlayer.setState({ positionMs: audio.currentTime * 1000 });

      if (track) {
        const playedMs = audio.currentTime * 1000;
        const threshold = Math.min(Math.max(30_000, track.durationMs * 0.5), Math.max(5_000, track.durationMs - 1));
        if (!reported.current.posted || reported.current.id !== track.id) {
          if (reported.current.id !== track.id) reported.current = { id: track.id, posted: false };
          if (playedMs >= threshold) {
            reported.current.posted = true;
            void api
              .recordPlay(track.id, Math.round(playedMs), state.contextLabel || undefined)
              .catch(() => undefined);
          }
        }
      }

      if ("mediaSession" in navigator && Number.isFinite(audio.duration) && audio.duration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: audio.duration,
            position: Math.min(audio.currentTime, audio.duration),
            playbackRate: audio.playbackRate,
          });
        } catch {
          // some browsers reject position state; harmless
        }
      }

      // Warm the next track once we are 80% through the current one.
      const nextTrack = state.queue[state.index + 1];
      if (
        nextTrack &&
        audio.duration > 0 &&
        audio.currentTime / audio.duration > 0.8 &&
        preloaded.current !== nextTrack.id
      ) {
        preloaded.current = nextTrack.id;
        preloader.src = api.trackStreamUrl(nextTrack.id);
      }
    };
    const onEnded = (): void => usePlayer.getState().next(true);
    const onError = (): void => {
      if (!audio.src) return;
      usePlayer.setState({ isPlaying: false });
      pushToast("Lagu gagal diputar (file mungkin sudah dihapus).", "error");
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    if ("mediaSession" in navigator) {
      const media = navigator.mediaSession;
      const actions: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
        ["play", () => usePlayer.getState().togglePlay()],
        ["pause", () => usePlayer.getState().togglePlay()],
        ["previoustrack", () => usePlayer.getState().prev()],
        ["nexttrack", () => usePlayer.getState().next()],
        [
          "seekto",
          (details) => {
            if (typeof details.seekTime === "number") usePlayer.getState().seek(details.seekTime * 1000);
          },
        ],
        ["seekbackward", () => usePlayer.getState().seek(Math.max(0, audio.currentTime * 1000 - 10_000))],
        ["seekforward", () => usePlayer.getState().seek(audio.currentTime * 1000 + 10_000)],
      ];
      for (const [action, handler] of actions) {
        try {
          media.setActionHandler(action, handler);
        } catch {
          // unsupported action
        }
      }
    }

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, [pushToast]);

  // Reset bookkeeping whenever the current track changes.
  useEffect(() => {
    if (reported.current.id !== currentId) {
      reported.current = { id: currentId, posted: false };
    }
    preloaded.current = null;
    preloader.removeAttribute("src");
  }, [currentId]);

  useEffect(() => {
    const typing = (target: EventTarget | null): boolean => {
      const element = target as HTMLElement | null;
      if (!element) return false;
      const tag = element.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable;
    };

    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const player = usePlayer.getState();
      switch (event.code) {
        case "Space":
          event.preventDefault();
          player.togglePlay();
          break;
        case "ArrowRight":
          event.preventDefault();
          player.seek(player.positionMs + 5000);
          break;
        case "ArrowLeft":
          event.preventDefault();
          player.seek(player.positionMs - 5000);
          break;
        case "KeyN":
          player.next();
          break;
        case "KeyP":
          player.prev();
          break;
        case "KeyM":
          player.toggleMute();
          break;
        case "KeyS":
          player.toggleShuffle();
          break;
        case "KeyR":
          player.cycleRepeat();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
