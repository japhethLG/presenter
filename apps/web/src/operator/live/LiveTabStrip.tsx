import { BookOpen, MonitorPlay, ImageIcon, Music, Presentation, Type, X } from "lucide-react";
import { LIVE_TAB_TITLES, liveTabs, type LiveTab } from "@ewport/core";
import { IconButton } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

/**
 * Live's tabs (core/liveTabs.ts): each kind's last item, where it was left (a
 * presentation's slide, and the click on it its slideshow had played), the one
 * on the output marked. A tab's number is its key.
 */
const TAB_ICONS: Record<LiveTab, typeof Music> = {
  words: Type,
  songs: Music,
  bible: BookOpen,
  presentations: Presentation,
  media: ImageIcon,
};

/** The output plays the live presentation as its own slideshow (PowerPoint's, or LibreOffice's): an icon, not words, in Live's title bar or its tab. */
export function SlideshowMark() {
  return (
    <span
      className="slideshow-mark"
      role="img"
      aria-label="Slideshow"
      title="The output plays this presentation's own slideshow, with its animations: Next plays its next animation, or goes on to its next slide"
    >
      <MonitorPlay size={14} strokeWidth={1.75} aria-hidden />
    </span>
  );
}

export function LiveTabStrip() {
  const op = useOperatorContext();
  const order = liveTabs(op.grouping);
  return (
    <div className="live-tabs" role="tablist" aria-label="Live's tabs">
      {order.map((tab, i) => {
        const x = op.tabs.shown[tab];
        if (!x) return null;
        const on = op.tabs.active === tab;
        const count = op.slidesOf(x.item).length;
        const show = op.slideshowOf(x.item);
        const click =
          show && op.showAt?.file === show.file && op.showAt.index === x.index
            ? op.showAt.click
            : 0;
        const at = count > 1 ? `${x.index + 1}/${count}${click ? ` · click ${click}` : ""}` : "";
        const Icon = TAB_ICONS[tab];
        return (
          <div key={tab} className="live-tab" data-on={on || undefined}>
            <button
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${LIVE_TAB_TITLES[tab]} tab: ${x.item.title}${at ? `, ${at}` : ""}`}
              aria-keyshortcuts={String(i + 1)}
              title={`${LIVE_TAB_TITLES[tab]}: ${x.item.title}${at ? ` (${at})` : ""}. Key ${i + 1}`}
              onClick={() => op.switchTab(tab)}
            >
              {on && tab === "presentations" && op.slideshowPlaying ? (
                <SlideshowMark />
              ) : (
                <Icon className="live-tab-icon" size={14} strokeWidth={1.75} aria-hidden />
              )}
              <span className="live-tab-item">{x.item.title}</span>
              {at && <span className="live-tab-at">{at}</span>}
            </button>
            <IconButton
              icon={X}
              className="live-tab-close"
              label={`Close the ${LIVE_TAB_TITLES[tab]} tab`}
              onClick={() => op.closeTab(tab)}
            />
          </div>
        );
      })}
    </div>
  );
}
