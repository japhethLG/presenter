// Adding a song (/songs/new) or editing one (/songs/<song>/edit), signed in.
import {
  cleanLinks,
  type Song,
  type SongLink,
  sectionsToText,
  textToSections,
} from "@presenter/core";
import { useEffect, useState } from "react";
import { getRecord, sendSong } from "../shared/data/sync.ts";
import type { SongsPage } from "./data.ts";
import { LinkButton, PrimaryButton } from "./ui/Buttons.tsx";
import {
  Check,
  ErrorText,
  Fieldset,
  Form,
  FormTitle,
  fieldClass,
  labelClass,
  lyricsClass,
} from "./ui/Form.tsx";
import { BackButton, Empty, Page, TopBar } from "./ui/Page.tsx";

/** Adding a song, or (with `songId`) editing one: its whole record is fetched first, so what this page doesn't show is kept. */
export function SongForm({
  songId,
  collections,
  onDone,
}: {
  songId: string | null;
  collections: SongsPage["collections"];
  onDone(id: string | null): void;
}) {
  const [form, setForm] = useState({ title: "", author: "", copyright: "", lyrics: "" });
  const [links, setLinks] = useState<SongLink[]>([]);
  const [inCollections, setInCollections] = useState<Set<string>>(new Set());
  const [whole, setWhole] = useState<Song | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(Boolean(songId));
  useEffect(() => {
    if (!songId) return;
    getRecord<Song>("songs", songId)
      .then((s) => {
        setWhole(s);
        setForm({
          title: s.title,
          author: s.author,
          copyright: s.copyright,
          lyrics: sectionsToText(s.sections),
        });
        setLinks(s.links ?? []);
        setInCollections(
          new Set(collections.filter((c) => c.songIds.includes(songId)).map((c) => c.id)),
        );
        setBusy(false);
      })
      .catch((e: Error) =>
        setError(`Can't open the song: ${e.message || "can't reach the server"}`),
      );
  }, [songId]); // eslint-disable-line react-hooks/exhaustive-deps
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [k]: e.target.value });
  const setLink = (i: number, patch: Partial<SongLink>) =>
    setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const toggle = (id: string) =>
    setInCollections((s) => {
      if (s.has(id)) {
        s.delete(id);
        return new Set(s);
      }
      return new Set(s.add(id));
    });
  // an edit waits for the whole song, so nothing typed meanwhile is overwritten by it
  if (songId && !whole)
    return (
      <Page>
        <TopBar>
          <BackButton onClick={() => onDone(null)}>‹ Back</BackButton>
        </TopBar>
        {error ? <ErrorText>{error}</ErrorText> : <Empty>Opening the song…</Empty>}
      </Page>
    );
  return (
    <Page>
      <TopBar>
        <BackButton onClick={() => onDone(null)}>‹ {songId ? "Back" : "Songs"}</BackButton>
      </TopBar>
      <Form
        aria-label={songId ? "Edit the song" : "Add a song"}
        onSubmit={async (e) => {
          e.preventDefault();
          const sections = textToSections(form.lyrics);
          const checked = cleanLinks(links);
          if (!form.title.trim() || !sections.length)
            return setError("A song needs a title and some lyrics.");
          if (checked.problem) return setError(`${checked.problem}.`);
          const id = songId ?? `song-${crypto.randomUUID()}`;
          const base: Song = whole ?? {
            id,
            title: "",
            author: "",
            copyright: "",
            administrator: "",
            ccli: "",
            tags: "",
            sections: [],
          };
          const made: Song = {
            ...base,
            title: form.title.trim(),
            author: form.author.trim(),
            copyright: form.copyright.trim(),
            sections,
            links: checked.links,
            edited: true,
          };
          // the collections whose songs change
          const changed = collections
            .filter((c) => c.songIds.includes(id) !== inCollections.has(c.id))
            .map((c) => ({
              ...c,
              songIds: inCollections.has(c.id)
                ? [...c.songIds, id]
                : c.songIds.filter((x) => x !== id),
            }));
          setBusy(true);
          try {
            await sendSong(made, changed);
            onDone(id);
          } catch (err) {
            setError(`Not saved: ${(err as Error).message || "can't reach the server"}`);
            setBusy(false);
          }
        }}
      >
        <FormTitle>{songId ? "Edit the song" : "Add a song"}</FormTitle>
        <label className={labelClass}>
          Title
          <input className={fieldClass} required value={form.title} onChange={set("title")} />
        </label>
        <label className={labelClass}>
          Author
          <input className={fieldClass} value={form.author} onChange={set("author")} />
        </label>
        <label className={labelClass}>
          Copyright
          <input className={fieldClass} value={form.copyright} onChange={set("copyright")} />
        </label>
        <label className={labelClass}>
          Lyrics
          <span className="text-fg-subtle text-md">
            A label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide.
          </span>
          <textarea
            className={lyricsClass}
            rows={12}
            value={form.lyrics}
            onChange={set("lyrics")}
            placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"}
          />
        </label>
        <Fieldset legend="Links">
          {links.map((l, i) => (
            <div key={i} className="grid grid-cols-[34%_minmax(0,1fr)_42px] gap-1.5">
              <input
                className={fieldClass}
                aria-label={`Link ${i + 1} label`}
                placeholder="Label"
                value={l.label}
                onChange={(e) => setLink(i, { label: e.target.value })}
              />
              <input
                className={fieldClass}
                aria-label={`Link ${i + 1} address`}
                placeholder="youtube.com/…"
                value={l.url}
                onChange={(e) => setLink(i, { url: e.target.value })}
              />
              <button
                type="button"
                className="min-h-10.5 rounded-xl border border-line bg-surface text-[20px] text-fg-muted"
                aria-label={`Remove link ${i + 1}`}
                onClick={() => setLinks(links.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
          ))}
          <LinkButton
            className="self-start text-lg"
            onClick={() => setLinks([...links, { label: "", url: "" }])}
          >
            + Add a link
          </LinkButton>
        </Fieldset>
        {collections.length > 0 && (
          <Fieldset legend="Collections">
            {collections.map((c) => (
              <Check key={c.id} checked={inCollections.has(c.id)} onChange={() => toggle(c.id)}>
                {c.title}
              </Check>
            ))}
          </Fieldset>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <PrimaryButton disabled={busy}>
          {busy ? (whole || !songId ? "Saving…" : "Opening…") : songId ? "Save" : "Add the song"}
        </PrimaryButton>
      </Form>
    </Page>
  );
}
