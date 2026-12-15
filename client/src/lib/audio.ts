/**
 * One shared <audio> element for the whole app. The player store drives it
 * directly, so playback keeps running while the user navigates between pages.
 */
export const audio: HTMLAudioElement = new Audio();
audio.preload = "metadata";
audio.crossOrigin = "anonymous";

/** Second element used only to warm the next track (preload at 80%). */
export const preloader: HTMLAudioElement = new Audio();
preloader.preload = "auto";
