import { useState } from "react";
import type { LibraryProps } from "./types.ts";
import { Songs } from "./Songs.tsx";
import { Scripture } from "./Scripture.tsx";
import { Presentations } from "./Presentations.tsx";
import { Media } from "./Media.tsx";
import { Themes } from "./Themes.tsx";

type Tab = "songs" | "scripture" | "presentations" | "media" | "themes";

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
    <section className="panel library" hidden={props.hidden}>
      <header className="panel-head library-head">
        <nav className="tabs" role="tablist" aria-label="Library">
          {(["songs", "scripture", "presentations", "media", "themes"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className="tab"
              onClick={() => setTab(t)}
            >
              {t[0]!.toUpperCase() + t.slice(1)}
              {count[t] > 0 && (
                <span className="tab-count" aria-hidden>
                  {count[t]}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>
      <div className="library-content" role="tabpanel">
        {tab === "songs" && <Songs {...props} />}
        {tab === "scripture" && <Scripture {...props} />}
        {tab === "presentations" && <Presentations {...props} />}
        {tab === "media" && <Media {...props} />}
        {tab === "themes" && <Themes {...props} />}
      </div>
    </section>
  );
}
