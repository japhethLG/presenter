// The live video's playback: playing, paused, muted, where the output says it is, and seeking it.
import { useEffect, useRef, useState } from "react";
import type { SlideContent } from "@presenter/core";
import type { BusMessage } from "../../shared/platform/platform.ts";
import type { LiveTabs } from "./useLiveTabs.ts";

export function useMediaPlayback({
  live,
  liveSlides,
  passive,
  bus,
}: Pick<LiveTabs, "live"> & {
  liveSlides: SlideContent[];
  passive: boolean;
  bus: BroadcastChannel;
}) {
  // a live video (Media's, or another site's) starts playing, with sound, when it goes live; Live's media controls
  // play, pause, seek and mute it, and the output says where it is (MediaPlayback.ts)
  const liveSlideNow = liveSlides[Math.max(0, live?.index ?? 0)];
  const liveMedia: { key: string; kind: "video" | "embed" } | undefined = !live
    ? undefined
    : liveSlideNow?.embed
      ? { key: liveSlideNow.embed.url, kind: "embed" }
      : liveSlideNow?.media?.kind === "video"
        ? { key: liveSlideNow.media.file, kind: "video" }
        : undefined;
  const [mediaPlaying, setMediaPlaying] = useState(true);
  const [mediaMuted, setMediaMuted] = useState(false);
  const [soundAsk, setSoundAsk] = useState(0);
  /** Sound on: asked again even if it's already wanted, as the output's browser may have refused it. */
  const askSound = () => {
    setMediaMuted(false);
    setSoundAsk((n) => n + 1);
  };
  const [mediaReport, setMediaReport] = useState<
    | (import("../../shared/slides/MediaPlayback.ts").MediaReport & { key: string; when: number })
    | undefined
  >();
  useEffect(() => {
    setMediaPlaying(true);
    setMediaMuted(false);
    setMediaReport(undefined);
  }, [live?.item.id, liveMedia?.key]);
  const mediaKeyRef = useRef(liveMedia?.key);
  mediaKeyRef.current = liveMedia?.key;
  /** The live video to these seconds. */
  const seekMedia = (to: number) => {
    if (passive || !liveMedia) return;
    bus.postMessage({ type: "media-seek", key: liveMedia.key, to } satisfies BusMessage);
    setMediaReport((r) => r && { ...r, at: to, when: Date.now() });
  };

  return {
    liveMedia,
    mediaPlaying,
    setMediaPlaying,
    mediaMuted,
    setMediaMuted,
    soundAsk,
    askSound,
    mediaReport,
    setMediaReport,
    mediaKeyRef,
    seekMedia,
  };
}
