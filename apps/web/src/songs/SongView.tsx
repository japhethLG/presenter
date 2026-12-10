// A song (/songs/<song>): its words, large enough to sing from, with its links. The text size is
// this phone's (A− and A+), kept for the next song.
import { linkName, linkSite } from "@presenter/core";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SongList } from "./SongList.tsx";
import { OfflineNote, useSongs } from "./SongsLayout.tsx";
import { ActionButton } from "./ui/Buttons.tsx";
import { BackButton, Page, TopBar } from "./ui/Page.tsx";

const SCALE = "presenter.choir.scale";

export function SongView({ songId }: { songId: string }) {
  const navigate = useNavigate();
  const { page, editor } = useSongs();
  const [scale, setScale] = useState(() => Number(localStorage.getItem(SCALE)) || 1);
  const song = page.songs.find((s) => s.id === songId);
  useEffect(() => {
    document.title = song ? `${song.title} · Songs` : "Songs";
  }, [song]);
  // a song no longer on the page: the list, saying so
  if (!song) return <SongList missing />;
  const zoom = (by: number) => {
    const next = Math.min(2, Math.max(0.8, Math.round((scale + by) * 10) / 10));
    setScale(next);
    localStorage.setItem(SCALE, String(next));
  };
  return (
    <Page style={{ "--scale": scale } as React.CSSProperties}>
      <TopBar>
        <BackButton onClick={() => void navigate({ to: "/songs" })}>‹ Songs</BackButton>
        <span className="flex-1" />
        {editor && (
          <ActionButton
            onClick={() =>
              void navigate({ to: "/songs/$songId/edit", params: { songId: song.id } })
            }
          >
            Edit
          </ActionButton>
        )}
        <span
          className="inline-flex overflow-hidden rounded-lg border border-line [&>button+button]:[border-left:1px_solid_var(--border)]"
          role="group"
          aria-label="Text size"
        >
          <button
            type="button"
            className="h-8.5 w-10 border-none bg-surface"
            aria-label="Smaller text"
            onClick={() => zoom(-0.1)}
          >
            A−
          </button>
          <button
            type="button"
            className="h-8.5 w-10 border-none bg-surface"
            aria-label="Larger text"
            onClick={() => zoom(0.1)}
          >
            A+
          </button>
        </span>
      </TopBar>
      <OfflineNote />
      <h1 className="font-title text-[24px] tracking-tight">{song.title}</h1>
      <p className="mt-1 text-fg-subtle text-meta">
        {[song.author, song.copyright].filter(Boolean).join(" · ")}
      </p>
      {song.links.length > 0 && (
        <nav className="mt-3.5 mb-1 flex flex-wrap gap-2" aria-label="Links">
          {song.links.map((l) => (
            <a
              key={l.url}
              className="inline-flex h-9 items-center gap-1.5 rounded-[18px] border border-line bg-surface px-3 text-fg text-meta no-underline"
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {linkName(l)}
              {l.label.trim() && <span className="text-fg-subtle">{linkSite(l.url)}</span>}
            </a>
          ))}
        </nav>
      )}
      <div className="mt-4.5 flex flex-col gap-5">
        {song.sections.map((s, i) => (
          <section key={i}>
            {s.label && s.label !== song.sections[i - 1]?.label && (
              <h2 className="mb-1 font-title text-fg-subtle text-sm uppercase tracking-[0.06em]">
                {s.label}
              </h2>
            )}
            <p className="whitespace-pre-line text-[length:calc(18px*var(--scale,1))] leading-[1.5]">
              {s.lines.join("\n")}
            </p>
          </section>
        ))}
      </div>
    </Page>
  );
}
