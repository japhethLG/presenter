import { BookOpen, Music, Presentation, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { RemoteClient } from "./client.ts";
import type { RemoteItem, RemoteLibrary } from "@ewport/protocol";
import { type Run, ICON } from "./parts.ts";
import { ItemRow, typeIcon } from "./ItemRow.tsx";

type LibraryTab = "songs" | "scripture" | "media" | "presentations";
const LIBRARY_TABS: [LibraryTab, string][] = [
  ["songs", "Songs"],
  ["scripture", "Scripture"],
  ["media", "Media"],
  ["presentations", "Presentations"],
];

export function LibraryPanel({
  client,
  run,
  takeLive,
}: {
  client: RemoteClient;
  run: Run;
  takeLive(item: RemoteItem): void;
}) {
  const [lib, setLib] = useState<RemoteLibrary>();
  const [tab, setTab] = useState<LibraryTab>("songs");
  const [q, setQ] = useState("");
  const [lyrics, setLyrics] = useState<string[]>();
  const [bible, setBible] = useState<string>();
  const [ref, setRef] = useState("");
  const [verses, setVerses] = useState<{ found: { ref: string; text: string }[]; total: number }>();
  const [note, setNote] = useState<string>();
  useEffect(
    () =>
      void client
        .ask<RemoteLibrary>({ what: "library" })
        .then((l) => {
          setLib(l);
          setBible((b) => b ?? l.defaultBible ?? l.bibles[0]?.id);
        })
        .catch(() => undefined),
    [client],
  );
  // words of a song: asked of the operator page, a moment after typing stops
  useEffect(() => {
    if (q.trim().length < 3) return setLyrics(undefined);
    const t = setTimeout(
      () =>
        void client
          .ask<string[]>({ what: "song-search", q })
          .then(setLyrics)
          .catch(() => undefined),
      300,
    );
    return () => clearTimeout(t);
  }, [q, client]);
  const needle = q.trim().toLowerCase();
  const songs = useMemo(() => {
    if (!lib) return [];
    if (!needle) return lib.songs;
    const ids = new Set(lyrics ?? []);
    return lib.songs.filter((x) => x.title.toLowerCase().includes(needle) || ids.has(x.id));
  }, [lib, needle, lyrics]);
  const media = useMemo(
    () => (lib?.media ?? []).filter((p) => !needle || p.toLowerCase().includes(needle)),
    [lib, needle],
  );
  const presentations = useMemo(
    () =>
      (lib?.presentations ?? []).filter((p) => !needle || p.title.toLowerCase().includes(needle)),
    [lib, needle],
  );
  const findScripture = async (text: string) => {
    if (!bible || !text.trim()) return;
    setNote(undefined);
    const a = await client
      .ask<{ passage?: string; found?: { ref: string; text: string }[]; total?: number }>({
        what: "scripture",
        bible,
        text,
      })
      .catch((e: Error) => {
        setNote(e.message);
        return undefined;
      });
    if (!a) return;
    if (a.passage) {
      setVerses(undefined);
      run({ cmd: "preview", item: { scripture: { bible, passage: a.passage } } });
      setNote(`${a.passage}: in Preview.`);
    } else setVerses({ found: a.found ?? [], total: a.total ?? 0 });
  };
  const name = (path: string) => path.split("/").pop() ?? path;
  const LIMIT = 200;
  return (
    <section className="panel library" aria-label="Library">
      <div className="segmented" role="tablist" aria-label="Library">
        {LIBRARY_TABS.map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>
      {!lib && <p className="empty">Loading the library…</p>}
      {lib && tab !== "scripture" && (
        <label className="search">
          <Search {...ICON} size={16} />
          <input
            type="search"
            placeholder={tab === "songs" ? "Search titles and lyrics" : `Search ${tab}`}
            aria-label={tab === "songs" ? "Search songs" : `Search ${tab}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      )}
      {lib && tab === "songs" && (
        <ul className="list">
          {songs.slice(0, LIMIT).map((x) => (
            <ItemRow
              key={x.id}
              icon={Music}
              title={x.title}
              detail={x.author}
              onPreview={() => run({ cmd: "preview", item: { song: x.id } })}
              onLive={() => takeLive({ song: x.id })}
            />
          ))}
          {!songs.length && (
            <li className="empty">
              {needle ? "No song has that in its title or words." : "No songs in the library."}
            </li>
          )}
          {songs.length > LIMIT && (
            <li className="empty">{`${songs.length - LIMIT} more: search to narrow it.`}</li>
          )}
        </ul>
      )}
      {lib && tab === "scripture" && (
        <>
          <form
            className="scripture-form"
            onSubmit={(e) => {
              e.preventDefault();
              void findScripture(ref);
            }}
          >
            <select
              aria-label="Bible"
              value={bible ?? ""}
              onChange={(e) => setBible(e.target.value)}
            >
              {lib.bibles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <label className="search">
              <Search {...ICON} size={16} />
              <input
                type="search"
                aria-label="Reference"
                placeholder="Jn 3:16, or words of a verse"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
              />
            </label>
            <button type="submit" className="primary">
              Find
            </button>
          </form>
          {note && <p className="note">{note}</p>}
          {verses && (
            <ul className="list">
              {verses.found.map((v) => (
                <ItemRow
                  key={v.ref}
                  icon={BookOpen}
                  title={v.ref}
                  detail={v.text}
                  onPreview={() =>
                    bible && run({ cmd: "preview", item: { scripture: { bible, passage: v.ref } } })
                  }
                  onLive={() => bible && takeLive({ scripture: { bible, passage: v.ref } })}
                />
              ))}
              {!verses.found.length && (
                <li className="empty">No verse in this Bible has these words.</li>
              )}
              {verses.total > verses.found.length && (
                <li className="empty">{`${verses.total - verses.found.length} more: add a word to narrow it.`}</li>
              )}
            </ul>
          )}
          {!verses && !note && (
            <p className="empty">Type a reference to preview it, or words of a verse to find it.</p>
          )}
        </>
      )}
      {lib && tab === "media" && (
        <ul className="list">
          {media.map((p) => (
            <ItemRow
              key={p}
              icon={typeIcon("media", p)}
              title={name(p)}
              onPreview={() => run({ cmd: "preview", item: { media: p } })}
              onLive={() => takeLive({ media: p })}
            />
          ))}
          {!media.length && <li className="empty">No pictures or videos.</li>}
        </ul>
      )}
      {lib && tab === "presentations" && (
        <ul className="list">
          {presentations.map((p) => (
            <ItemRow
              key={p.id}
              icon={Presentation}
              title={p.title}
              onPreview={() => run({ cmd: "preview", item: { presentation: p.id } })}
              onLive={() => takeLive({ presentation: p.id })}
            />
          ))}
          {!presentations.length && <li className="empty">No presentations.</li>}
        </ul>
      )}
    </section>
  );
}
