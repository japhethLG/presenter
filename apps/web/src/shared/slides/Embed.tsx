// Videos and pages from other sites (core/links.ts embedOf). The output window
// plays them with the site's own player; everywhere else (Preview, Live, the
// thumbnails, the library) shows a still picture, so only one player makes
// sound. YouTube and Vimeo players take play, pause, seek and mute from the
// operator, and say where they are (MediaPlayback.ts).
import { useContext, useEffect, useRef } from "react";
import { embedOf, type Embed } from "@presenter/core";
import { MediaPlaybackContext, type MediaReport } from "./MediaPlayback.ts";

export function EmbedLayer({
  url,
  title,
  thumbnail,
}: {
  url: string;
  title: string;
  thumbnail?: string;
}) {
  const { play } = useContext(MediaPlaybackContext);
  const found = embedOf(url);
  if (!found) return null;
  // a still the site described (oEmbed), where the address alone gives none
  const embed = { ...found, thumbnail: found.thumbnail ?? thumbnail };
  return play ? <EmbedPlayer embed={embed} /> : <EmbedPoster embed={embed} title={title} />;
}

/** A still: the site's picture when it has one, with the site's name and a play mark. */
export function EmbedPoster({ embed, title }: { embed: Embed; title?: string }) {
  return (
    <div
      data-slot="layer"
      data-kind="embed-poster"
      className="absolute inset-0 flex items-center justify-center overflow-hidden bg-[#0b0c0e]"
      data-site={embed.site}
    >
      {embed.thumbnail && (
        <img
          className="absolute inset-0 h-full w-full object-cover"
          src={embed.thumbnail}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
      )}
      <div className="relative flex max-w-[80%] items-center gap-6 whitespace-nowrap rounded-[80px] bg-[rgb(0_0_0/0.72)] px-11 py-7 text-white [font:600_56px/1.2_system-ui,_sans-serif]">
        <svg className="h-16 w-16 flex-none" viewBox="0 0 24 24" aria-hidden>
          <path d="M8 5v14l11-7z" fill="currentColor" />
        </svg>
        <span className="overflow-hidden text-ellipsis">
          {embed.site}
          {title ? ` · ${title}` : ""}
        </span>
      </div>
    </div>
  );
}

/** The site's player, in a frame: told what to do in that player's messages, and listened to for where it is. */
function EmbedPlayer({ embed }: { embed: Embed }) {
  const { playing, muted, seek, report } = useContext(MediaPlaybackContext);
  const frame = useRef<HTMLIFrameElement>(null);
  const post = (message: object) =>
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), "*");
  const youtube = (func: string, args: unknown[] = []) => {
    // YouTube's player answers commands once told someone is listening
    post({ event: "listening", id: 1, channel: "widget" });
    post({ event: "command", func, args });
  };
  const send = (play: boolean) => {
    if (embed.control === "youtube") youtube(play ? "playVideo" : "pauseVideo");
    else if (embed.control === "vimeo") post({ method: play ? "play" : "pause" });
  };
  const sendMuted = (on: boolean) => {
    if (embed.control === "youtube") youtube(on ? "mute" : "unMute");
    else if (embed.control === "vimeo") post({ method: "setVolume", value: on ? 0 : 1 });
  };
  const now = useRef({ playing, muted, report });
  now.current = { playing, muted, report };
  useEffect(() => send(playing), [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => sendMuted(muted), [muted]); // eslint-disable-line react-hooks/exhaustive-deps
  // each seek asked for once, and none asked for before this video came up
  const sought = useRef(seek?.n);
  useEffect(() => {
    if (!seek || seek.n === sought.current) return;
    sought.current = seek.n;
    if (embed.control === "youtube") youtube("seekTo", [seek.to, true]);
    else if (embed.control === "vimeo") post({ method: "setCurrentTime", value: seek.to });
  }, [seek?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // where the player is: YouTube's infoDelivery, Vimeo's timeupdate, play and pause
  useEffect(() => {
    const last: MediaReport = { at: 0, duration: 0, playing: true, muted: false };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let d: { event?: string; info?: Record<string, unknown>; data?: Record<string, unknown> };
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (!d || typeof d !== "object") return;
      if (
        embed.control === "youtube" &&
        (d.event === "infoDelivery" || d.event === "initialDelivery") &&
        d.info
      ) {
        const i = d.info;
        if (typeof i.currentTime === "number") last.at = i.currentTime;
        if (typeof i.duration === "number") last.duration = i.duration;
        // 1: playing, 3: buffering (about to play); 2: paused, 0: ended
        if (typeof i.playerState === "number")
          last.playing = i.playerState === 1 || i.playerState === 3;
        if (typeof i.muted === "boolean") last.muted = i.muted;
        now.current.report?.({ ...last });
      } else if (embed.control === "vimeo") {
        if (d.event === "ready")
          for (const value of ["timeupdate", "play", "pause", "ended"])
            post({ method: "addEventListener", value });
        else if (d.event === "timeupdate" && d.data) {
          if (typeof d.data.seconds === "number") last.at = d.data.seconds;
          if (typeof d.data.duration === "number") last.duration = d.data.duration;
          now.current.report?.({ ...last, muted: now.current.muted });
        } else if (d.event === "play" || d.event === "pause" || d.event === "ended") {
          last.playing = d.event === "play";
          now.current.report?.({ ...last, muted: now.current.muted });
        }
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [embed.control]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <iframe
      ref={frame}
      data-slot="layer"
      data-kind="embed-frame"
      className="absolute inset-0 h-full w-full bg-black [border:0]"
      src={embed.src}
      title={embed.site}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      // YouTube refuses to play without knowing which site embeds it (its error 153)
      referrerPolicy="strict-origin-when-cross-origin"
      // the player may not listen yet when the frame says it has loaded
      onLoad={() =>
        [300, 1500].forEach((ms) => {
          setTimeout(() => {
            send(now.current.playing);
            if (now.current.muted) sendMuted(true);
            // Vimeo's player says it's ready once asked to
            if (embed.control === "vimeo")
              post({ method: "addEventListener", value: "timeupdate" });
          }, ms);
        })
      }
    />
  );
}
