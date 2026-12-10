import { type BibleBook, completeBook, completeTitle } from "@presenter/core";
import type { RemoteItem, RemoteLibrary } from "@presenter/protocol";
import { BookOpen, Music, Presentation } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useInlineCompletion } from "../shared/ui/useInlineCompletion.tsx";
import type { RemoteClient } from "./client.ts";
import { ItemRow, typeIcon } from "./ItemRow.tsx";
import type { Run } from "./parts.ts";
import { Button } from "./ui/Button.tsx";
import { Select } from "./ui/Field.tsx";
import { List, Panel } from "./ui/Panel.tsx";
import { SearchField } from "./ui/SearchField.tsx";
import { Segment, Segmented } from "./ui/Segmented.tsx";
import { EMPTY } from "./ui/text.ts";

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
  className,
}: {
  client: RemoteClient;
  run: Run;
  takeLive(item: RemoteItem): void;
  className?: string;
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
  // a song's title or a book's name begun: the rest of it, greyed, for Tab or → (as the operator's)
  const titles = useInlineCompletion({
    value: q,
    complete: (v) =>
      tab === "songs" && lib
        ? completeTitle(
            v,
            lib.songs.map((s) => s.title),
          )
        : undefined,
    onAccept: setQ,
  });
  const books = useMemo<BibleBook[]>(
    () =>
      (lib?.bibles.find((b) => b.id === bible)?.books ?? []).map((name, i) => ({
        number: i + 1,
        name,
        abbrev: "",
        chapters: [],
      })),
    [lib, bible],
  );
  const reference = useInlineCompletion({
    value: ref,
    complete: (v) => completeBook(v, books),
    onAccept: (name) => setRef(`${name} `),
  });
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
    <Panel className={className} aria-label="Library">
      <Segmented role="tablist" aria-label="Library">
        {LIBRARY_TABS.map(([t, label]) => (
          <Segment
            tight
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {label}
          </Segment>
        ))}
      </Segmented>
      {!lib && <p className={EMPTY}>Loading the library…</p>}
      {lib && tab !== "scripture" && (
        <SearchField
          placeholder={tab === "songs" ? "Search titles and lyrics" : `Search ${tab}`}
          aria-label={tab === "songs" ? "Search songs" : `Search ${tab}`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          {...titles.inputProps}
          after={titles.ghost}
        />
      )}
      {lib && tab === "songs" && (
        <List>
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
            <li className={EMPTY}>
              {needle ? "No song has that in its title or words." : "No songs in the library."}
            </li>
          )}
          {songs.length > LIMIT && (
            <li className={EMPTY}>{`${songs.length - LIMIT} more: search to narrow it.`}</li>
          )}
        </List>
      )}
      {lib && tab === "scripture" && (
        <>
          <form
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void findScripture(ref);
            }}
          >
            <Select
              className="col-span-full"
              aria-label="Bible"
              value={bible ?? ""}
              onChange={(e) => setBible(e.target.value)}
            >
              {lib.bibles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
            <SearchField
              aria-label="Reference"
              placeholder="Jn 3:16, gen 1 1, or words of a verse"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              {...reference.inputProps}
              after={reference.ghost}
            />
            <Button type="submit" variant="primary">
              Find
            </Button>
          </form>
          {note && <p className="m-0 text-md text-fg-muted">{note}</p>}
          {verses && (
            <List>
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
                <li className={EMPTY}>No verse in this Bible has these words.</li>
              )}
              {verses.total > verses.found.length && (
                <li
                  className={EMPTY}
                >{`${verses.total - verses.found.length} more: add a word to narrow it.`}</li>
              )}
            </List>
          )}
          {!verses && !note && (
            <p className={EMPTY}>Type a reference to preview it, or words of a verse to find it.</p>
          )}
        </>
      )}
      {lib && tab === "media" && (
        <List>
          {media.map((p) => (
            <ItemRow
              key={p}
              icon={typeIcon("media", p)}
              title={name(p)}
              onPreview={() => run({ cmd: "preview", item: { media: p } })}
              onLive={() => takeLive({ media: p })}
            />
          ))}
          {!media.length && <li className={EMPTY}>No pictures or videos.</li>}
        </List>
      )}
      {lib && tab === "presentations" && (
        <List>
          {presentations.map((p) => (
            <ItemRow
              key={p.id}
              icon={Presentation}
              title={p.title}
              onPreview={() => run({ cmd: "preview", item: { presentation: p.id } })}
              onLive={() => takeLive({ presentation: p.id })}
            />
          ))}
          {!presentations.length && <li className={EMPTY}>No presentations.</li>}
        </List>
      )}
    </Panel>
  );
}
