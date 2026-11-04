import { useState } from "react";
import { Button, Panel, PanelHead } from "../../shared/ui/index.ts";
import type { LibraryProps } from "./types.ts";
import { Songs } from "./Songs.tsx";
import { Scripture } from "./Scripture.tsx";
import { Presentations } from "./Presentations.tsx";
import { Media } from "./Media.tsx";
import { Themes } from "./Themes.tsx";

type Tab = "songs" | "scripture" | "presentations" | "media" | "themes";

/**
 * A tab: the header's height, no border, an accent line under the one shown. Its pointer rule
 * outranked `button:hover` and `button:active`, so it stays clear under the pointer, pressed too.
 */
const TAB = [
  "h-full rounded-none border-0 border-none border-current",
  "[box-shadow:inset_0_-2px_0_transparent]",
  "enabled:hover:bg-transparent enabled:hover:bg-position-[0_0]",
  "enabled:hover:active:bg-transparent enabled:hover:active:bg-position-[0_0]",
  "aria-selected:text-fg aria-selected:[box-shadow:inset_0_-2px_0_var(--accent)]",
].join(" ");

export function Library(props: LibraryProps) {
  const [tab, setTab] = useState<Tab>("songs");
  const count: Record<Tab, number> = {
    songs: props.songs.length,
    scripture: props.bibles.size,
    presentations: props.presentations.length,
    media: props.media.length + props.links.length,
    themes: props.themes.length + 2,
  };
  return (
    <Panel hidden={props.hidden}>
      <PanelHead className="pl-1">
        <nav className="flex h-full" role="tablist" aria-label="Library">
          {(["songs", "scripture", "presentations", "media", "themes"] as const).map((t) => (
            <Button
              key={t}
              type="button"
              role="tab"
              variant="ghost"
              aria-selected={tab === t}
              className={TAB}
              onClick={() => setTab(t)}
            >
              {t[0]!.toUpperCase() + t.slice(1)}
              {count[t] > 0 && (
                <span className="ml-0.5 text-xs text-fg-subtle tabular-nums" aria-hidden>
                  {count[t]}
                </span>
              )}
            </Button>
          ))}
        </nav>
      </PanelHead>
      <div className="flex-1 min-h-0 flex flex-col" role="tabpanel">
        {tab === "songs" && <Songs {...props} />}
        {tab === "scripture" && <Scripture {...props} />}
        {tab === "presentations" && <Presentations {...props} />}
        {tab === "media" && <Media {...props} />}
        {tab === "themes" && <Themes {...props} />}
      </div>
    </Panel>
  );
}
