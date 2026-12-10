import { BookOpen, MonitorPlay, ImageIcon, Music, Presentation, Type, X } from "lucide-react";
import { LIVE_TAB_TITLES, liveTabs, type LiveTab } from "@presenter/core";
import { BG_CLEAR, Button, cn, IconButton } from "../../shared/ui/index.ts";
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
      className="flex-none inline-flex text-live"
      role="img"
      aria-label="Slideshow"
      title="The output plays this presentation's own slideshow, with its animations: Next plays its next animation, or goes on to its next slide"
    >
      <MonitorPlay size={14} strokeWidth={1.75} aria-hidden />
    </span>
  );
}

/**
 * A tab's button: the tab's own, borderless and clear, its background unchanged under the pointer
 * or pressed (the old rule outranked the button's); white on the tab on the output.
 */
const TAB_BUTTON = cn(
  "flex flex-1 min-w-0 h-full gap-1.5 py-0 pr-1 pl-2 border-0 border-none border-current",
  BG_CLEAR,
  "enabled:hover:bg-transparent enabled:hover:bg-position-[0_0]",
  "enabled:active:bg-transparent enabled:active:bg-position-[0_0]",
  "text-sm text-fg-muted group-data-on/tab:text-fg",
);

/** Folded away on a tab neither on the output, pointed at nor focused: the room is the titles'. */
const CLOSE = cn(
  "flex-none w-5.5 h-5.5 mr-0.5 opacity-60 hover:opacity-100",
  "[[data-slot=live-tab]:not([data-on]):not(:hover):not(:focus-within)_&]:w-0",
  "[[data-slot=live-tab]:not([data-on]):not(:hover):not(:focus-within)_&]:m-0",
  "[[data-slot=live-tab]:not([data-on]):not(:hover):not(:focus-within)_&]:p-0",
  "[[data-slot=live-tab]:not([data-on]):not(:hover):not(:focus-within)_&]:opacity-0",
  "[[data-slot=live-tab]:not([data-on]):not(:hover):not(:focus-within)_&]:overflow-hidden",
);

export function LiveTabStrip() {
  const op = useOperatorContext();
  const order = liveTabs(op.grouping);
  return (
    <div
      className="flex-1 min-w-0 flex items-stretch gap-1 h-full py-[5px] px-0 overflow-x-auto [scrollbar-width:none]"
      role="tablist"
      aria-label="Live's tabs"
    >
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
          <div
            key={tab}
            data-slot="live-tab"
            className={cn(
              "group/tab flex-[1_1_0] min-w-24 max-w-80 flex items-center",
              "border border-line rounded-sm bg-surface-2 hover:bg-surface-3",
              "data-on:grow-2 data-on:border-live data-on:bg-surface-1",
              "data-on:[box-shadow:inset_0_-2px_0_var(--live)]",
            )}
            data-on={on || undefined}
          >
            <Button
              type="button"
              className={TAB_BUTTON}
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
                <Icon
                  className="flex-none text-fg-subtle group-data-on/tab:text-live"
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden
                />
              )}
              <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-left">
                {x.item.title}
              </span>
              {at && <span className="flex-none text-xs text-fg-subtle tabular-nums">{at}</span>}
            </Button>
            <IconButton
              icon={X}
              className={CLOSE}
              label={`Close the ${LIVE_TAB_TITLES[tab]} tab`}
              onClick={() => op.closeTab(tab)}
            />
          </div>
        );
      })}
    </div>
  );
}
