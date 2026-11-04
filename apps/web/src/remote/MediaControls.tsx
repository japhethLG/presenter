import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { clock, followedAt } from "../shared/slides/MediaPlayback.ts";
import type { RemoteState } from "@ewport/protocol";
import { type Run, ICON } from "./parts.ts";

export function MediaControls({
  media,
  run,
}: {
  media: NonNullable<RemoteState["media"]>;
  run: Run;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!media.playing || media.at === undefined) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [media.playing, media.when]);
  const known = media.at !== undefined && (media.duration ?? 0) > 0;
  const at = known
    ? followedAt({
        at: media.at!,
        duration: media.duration!,
        playing: media.playing,
        muted: media.muted,
        when: media.when!,
      })
    : 0;
  const off = !media.controllable;
  return (
    <div
      className="media"
      role="toolbar"
      aria-label="Video"
      title={off ? "This site's player can't be told what to do from here" : undefined}
    >
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={() => run({ cmd: "media", action: media.playing ? "pause" : "play" })}
      >
        {media.playing ? <Pause {...ICON} /> : <Play {...ICON} />}
      </button>
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label="Back to the start"
        onClick={() => run({ cmd: "media", action: "start" })}
      >
        <RotateCcw {...ICON} />
      </button>
      <span className="time">{known ? clock(at) : "–:––"}</span>
      <input
        type="range"
        aria-label="Where the video is"
        min={0}
        max={known ? media.duration : 1}
        step={0.5}
        value={known ? at : 0}
        disabled={off || !known}
        onChange={(e) => run({ cmd: "media", action: "seek", to: Number(e.target.value) })}
      />
      <span className="time">{known ? clock(media.duration!) : "–:––"}</span>
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label={media.muted ? "Turn the sound on" : "Mute"}
        onClick={() => run({ cmd: "media", action: media.muted ? "sound" : "mute" })}
      >
        {media.muted ? <VolumeX {...ICON} /> : <Volume2 {...ICON} />}
      </button>
    </div>
  );
}
