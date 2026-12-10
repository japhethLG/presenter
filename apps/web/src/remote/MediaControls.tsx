import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { clock, followedAt } from "../shared/slides/MediaPlayback.ts";
import type { RemoteState } from "@presenter/protocol";
import { type Run, ICON } from "./parts.ts";
import { Button } from "./ui/Button.tsx";
import { Input } from "./ui/Field.tsx";

/** Where the video is, and how long it is. */
const TIME = "flex-none min-w-9.5 text-center text-sm tabular-nums text-fg-muted";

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
      className="flex items-center gap-1.5 p-1.5 rounded-lg bg-surface-0 border border-line"
      role="toolbar"
      aria-label="Video"
      title={off ? "This site's player can't be told what to do from here" : undefined}
    >
      <Button
        size="icon"
        type="button"
        disabled={off}
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={() => run({ cmd: "media", action: media.playing ? "pause" : "play" })}
      >
        {media.playing ? <Pause {...ICON} /> : <Play {...ICON} />}
      </Button>
      <Button
        size="icon"
        type="button"
        disabled={off}
        aria-label="Back to the start"
        onClick={() => run({ cmd: "media", action: "start" })}
      >
        <RotateCcw {...ICON} />
      </Button>
      <span className={TIME}>{known ? clock(at) : "–:––"}</span>
      <Input
        type="range"
        className="flex-1 min-w-10 min-h-0 p-0 border-0 border-none border-current bg-transparent accent-accent"
        aria-label="Where the video is"
        min={0}
        max={known ? media.duration : 1}
        step={0.5}
        value={known ? at : 0}
        disabled={off || !known}
        onChange={(e) => run({ cmd: "media", action: "seek", to: Number(e.target.value) })}
      />
      <span className={TIME}>{known ? clock(media.duration!) : "–:––"}</span>
      <Button
        size="icon"
        type="button"
        disabled={off}
        aria-label={media.muted ? "Turn the sound on" : "Mute"}
        onClick={() => run({ cmd: "media", action: media.muted ? "sound" : "mute" })}
      >
        {media.muted ? <VolumeX {...ICON} /> : <Volume2 {...ICON} />}
      </Button>
    </div>
  );
}
