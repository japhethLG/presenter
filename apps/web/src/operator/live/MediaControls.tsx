import { useEffect, useRef, useState } from "react";
import { Pause, RotateCcw, Volume2, VolumeX, Play } from "lucide-react";
import { embedOf } from "@presenter/core";
import { clock, followedAt } from "../../shared/slides/MediaPlayback.ts";
import { cn, IconButton, Input } from "../../shared/ui/index.ts";
import { MONITOR_SEP, MONITOR_TOOL, MONITOR_TOOLBAR } from "./PageControls.tsx";

const TIME = "flex-none min-w-[38px] text-center text-xs tabular-nums text-[#e8e9ec]";
import { useOperatorContext } from "../state/OperatorContext.tsx";

/**
 * A live video's controls, on the Live monitor (as a document's page tools
 * are): play and pause, back to its start, where it is (dragged to seek) and
 * how long it is, and its sound. The output says where it is; a site's player
 * that can't be told (Facebook, TikTok…) can only be taken off the output.
 */
export function MediaControls({ media }: { media: { key: string; kind: "video" | "embed" } }) {
  const op = useOperatorContext();
  const controllable = media.kind === "video" || Boolean(embedOf(media.key)?.control);
  const r = op.mediaReport;
  // where it is now, between the output's reports
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r?.playing) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [r?.playing, r?.when]);
  const [dragged, setDragged] = useState<number>();
  const seekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const at = dragged ?? (r ? followedAt(r) : 0);
  const duration = r?.duration ?? 0;
  const muted = r ? r.muted : op.mediaMuted;
  const known = Boolean(r && duration > 0);
  const seek = (to: number) => {
    setDragged(to);
    clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(() => {
      op.seekMedia(to);
      setDragged(undefined);
    }, 150);
  };
  const why = !controllable
    ? "This site's player can't be told what to do from here: take it off the output instead"
    : undefined;
  return (
    <div
      data-slot="media-controls"
      className={cn(MONITOR_TOOLBAR, "gap-1 pr-1.5")}
      role="toolbar"
      aria-label="Video"
      title={why}
    >
      <IconButton
        className={MONITOR_TOOL}
        icon={op.mediaPlaying ? Pause : Play}
        label={op.mediaPlaying ? "Pause" : "Play"}
        disabled={!controllable}
        onClick={() => op.setMediaPlaying(!op.mediaPlaying)}
      />
      <IconButton
        className={MONITOR_TOOL}
        icon={RotateCcw}
        label="Back to the start"
        disabled={!controllable}
        onClick={() => {
          op.seekMedia(0);
          op.setMediaPlaying(true);
        }}
      />
      <span className={TIME} data-testid="media-at">
        {known ? clock(at) : "–:––"}
      </span>
      <Input
        type="range"
        className="flex-1 min-w-15 h-1 accent-accent cursor-pointer disabled:cursor-default disabled:opacity-50"
        aria-label="Where the video is"
        min={0}
        max={known ? duration : 1}
        step={0.1}
        value={known ? Math.min(at, duration) : 0}
        disabled={!controllable || !known}
        title={
          known
            ? undefined
            : controllable
              ? "Where the video is shows once the output plays it"
              : why
        }
        onChange={(e) => seek(Number(e.target.value))}
      />
      <span className={TIME} data-testid="media-duration">
        {known ? clock(duration) : "–:––"}
      </span>
      <span className={MONITOR_SEP} />
      <IconButton
        className={MONITOR_TOOL}
        icon={muted ? VolumeX : Volume2}
        label={muted ? "Turn the sound on" : "Mute"}
        aria-pressed={muted}
        disabled={!controllable}
        // muted by the output's browser, not by the operator: it plays sound only once its window has been clicked
        {...(muted && !op.mediaMuted
          ? {
              title:
                "The browser kept the sound off: click the output window once, then turn the sound on",
            }
          : {})}
        onClick={() => (muted ? op.askSound() : op.setMediaMuted(true))}
      />
    </div>
  );
}
