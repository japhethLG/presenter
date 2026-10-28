// Videos and pages from other sites (core/links.ts embedOf). The output window
// plays them with the site's own player; everywhere else (Preview, Live, the
// thumbnails, the library) shows a still picture, so only one player makes
// sound. YouTube and Vimeo players take play and pause from the operator.
import { createContext, useContext, useEffect, useRef } from "react";
import { embedOf, type Embed } from "@ewport/core";

/** Set by the output window: play the players there, and whether they should be playing. */
export const EmbedPlayback = createContext<{ play: boolean; playing: boolean }>({ play: false, playing: false });

export function EmbedLayer({ url, title, thumbnail }: { url: string; title: string; thumbnail?: string }) {
  const { play, playing } = useContext(EmbedPlayback);
  const found = embedOf(url);
  if (!found) return null;
  // a still the site described (oEmbed), where the address alone gives none
  const embed = { ...found, thumbnail: found.thumbnail ?? thumbnail };
  return play ? <EmbedPlayer embed={embed} playing={playing} /> : <EmbedPoster embed={embed} title={title} />;
}

/** A still: the site's picture when it has one, with the site's name and a play mark. */
export function EmbedPoster({ embed, title }: { embed: Embed; title?: string }) {
  return (
    <div className="layer embed-poster" data-site={embed.site}>
      {embed.thumbnail && <img src={embed.thumbnail} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} />}
      <div className="embed-badge">
        <svg viewBox="0 0 24 24" aria-hidden><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        <span>{embed.site}{title ? ` · ${title}` : ""}</span>
      </div>
    </div>
  );
}

/** The site's player, in a frame; play and pause are sent as that player's messages. */
function EmbedPlayer({ embed, playing }: { embed: Embed; playing: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const send = (play: boolean) => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    if (embed.control === "youtube") {
      // YouTube's player answers commands once told someone is listening
      w.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      w.postMessage(JSON.stringify({ event: "command", func: play ? "playVideo" : "pauseVideo", args: [] }), "*");
    } else if (embed.control === "vimeo") w.postMessage(JSON.stringify({ method: play ? "play" : "pause" }), "*");
  };
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => send(playing), [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <iframe
      ref={frame}
      className="layer embed-frame"
      src={embed.src}
      title={embed.site}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      // YouTube refuses to play without knowing which site embeds it (its error 153)
      referrerPolicy="strict-origin-when-cross-origin"
      // the player may not listen yet when the frame says it has loaded
      onLoad={() => [300, 1500].forEach((ms) => setTimeout(() => send(playingRef.current), ms))}
    />
  );
}
