// A live video's playback: a video of the library's (Media) or one from
// another site (YouTube, Vimeo). The output window plays it and says where it
// is (`report`); the operator plays, pauses, seeks and mutes it from Live
// (operator/live/MediaControls.tsx), and Live's monitor follows where the
// output is (`follow`), muted. A theme's background video isn't this: it just
// loops, muted.
import { createContext } from "react";

/** Where a live video is, as the output says. */
export interface MediaReport {
  /** Seconds in, and its length (0 while not known). */
  at: number;
  duration: number;
  playing: boolean;
  muted: boolean;
}

export interface MediaPlayback {
  /** Play the sites' players (the output window); elsewhere their still. */
  play: boolean;
  playing: boolean;
  muted: boolean;
  /** Sound asked for again (the `n`th time): the browser may have refused it before. */
  soundAsk?: number;
  /** A seek asked for: to these seconds, the `n`th ask (each one seeks once). */
  seek?: { to: number; n: number };
  /** The output: says where the video is, as it plays. */
  report?(r: MediaReport): void;
  /** Live's monitor: where the output is, said at `when` (ms since 1970). */
  follow?: MediaReport & { when: number };
}

export const MediaPlaybackContext = createContext<MediaPlayback>({
  play: false,
  playing: true,
  muted: true,
});

/** "1:05", "1:02:09". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Where a followed video is now: where it was said to be, plus the time since, if it's playing. */
export const followedAt = (f: MediaReport & { when: number }, now = Date.now()) => {
  const at = f.at + (f.playing ? (now - f.when) / 1000 : 0);
  return f.duration > 0 ? Math.min(at, f.duration) : at;
};
