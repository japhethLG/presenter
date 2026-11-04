// The songs page: every song of the church's library, to read on a phone,
// filtered by collection, with each song's links. No sign-in to read it; the
// church's account can sign in here to add songs. Its own addresses: /songs,
// and /songs/<song> for a song. The last songs fetched are kept, so it works
// offline too.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  cleanLinks,
  linkName,
  linkSite,
  sectionsToText,
  textToSections,
  type Song,
  type SongLink,
  type SongSection,
} from "@ewport/core";
import { startOffline } from "../shared/platform/offline.ts";
import {
  account,
  accountInfo,
  getRecord,
  ownServer,
  sendSong,
  signIn,
  signOut,
} from "../shared/data/sync.ts";
import { ActionButton, Chip, LinkButton, PrimaryButton } from "./ui/Buttons.tsx";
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
import { BackButton, Empty, Note, Page, TopBar } from "./ui/Page.tsx";
import "./styles.css";

interface PageSong {
  id: string;
  title: string;
  author: string;
  copyright: string;
  sections: SongSection[];
  links: SongLink[];
}
interface SongsPage {
  account: string;
  collections: { id: string; title: string; songIds: string[] }[];
  songs: PageSong[];
}

const KEPT = "presenter.songs-page";
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

// ---- addresses: /songs is the list, /songs/<song> a song (the site's root is this page's base)

const ROOT = new URL("./", document.baseURI);
const listPath = new URL("songs", ROOT).pathname;
const songPath = (id: string) => new URL(`songs/${encodeURIComponent(id)}`, ROOT).pathname;
/** The song the address names: /songs/<song>, or the earlier songs.html#<song>. */
function songInAddress(): string {
  const rest = location.pathname.slice(ROOT.pathname.length).replace(/^songs(\.html)?\/?/, "");
  return decodeURIComponent(rest || location.hash.slice(1));
}
function go(path: string) {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo(0, 0);
}

function load(): { page: SongsPage; at: number } | null {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "null");
  } catch {
    return null;
  }
}

function Songs() {
  const [kept, setKept] = useState(load);
  const [state, setState] = useState<"loading" | "online" | "offline" | "missing">("loading");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [songId, setSongId] = useState(songInAddress);
  const [scale, setScale] = useState(
    () => Number(localStorage.getItem("presenter.choir.scale")) || 1,
  );
  const [panel, setPanel] = useState<"sign-in" | "add" | "edit" | null>(null);
  // signed in, and allowed to add: the account whose songs these are
  const [editor, setEditor] = useState<string | null>(null);

  const fetchSongs = () =>
    fetch(new URL("api/public/songs", ROOT))
      .then(async (res) => {
        if (res.status === 404) return setState("missing");
        if (!res.ok) throw new Error(String(res.status));
        const next = { page: (await res.json()) as SongsPage, at: Date.now() };
        localStorage.setItem(KEPT, JSON.stringify(next));
        setKept(next);
        setState("online");
      })
      .catch(() => setState("offline"));
  const checkEditor = () =>
    void accountInfo().then((info) => setEditor(info?.songsPage ? info.name : null));

  useEffect(() => {
    void fetchSongs();
    if (account()) checkEditor();
    const onPop = () => setSongId(songInAddress());
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  const page = kept?.page;
  const song = songId ? page?.songs.find((s) => s.id === songId) : undefined;
  useEffect(() => {
    document.title = song ? `${song.title} · Songs` : "Songs";
  }, [song]);
  const zoom = (by: number) => {
    const next = Math.min(2, Math.max(0.8, Math.round((scale + by) * 10) / 10));
    setScale(next);
    localStorage.setItem("presenter.choir.scale", String(next));
  };

  const q = plain(query);
  const shown = useMemo(() => {
    if (!page) return [];
    const ids =
      filter === "all"
        ? null
        : new Set(page.collections.find((c) => c.id === filter)?.songIds ?? []);
    return page.songs.filter(
      (s) =>
        (!ids || ids.has(s.id)) &&
        (!q ||
          plain(s.title).includes(q) ||
          s.sections.some((x) => x.lines.some((l) => plain(l).includes(q)))),
    );
  }, [page, filter, q]);

  if (state === "missing")
    return (
      <Page>
        <Empty>There is no songs page on this site.</Empty>
      </Page>
    );
  if (!page)
    return (
      <Page>
        <Empty>
          {state === "offline"
            ? "Can't reach the server, and the songs haven't been opened on this phone before."
            : "Loading…"}
        </Empty>
      </Page>
    );

  const offline = state === "offline" && (
    <Note>
      Offline: the songs as of{" "}
      {new Date(kept!.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
    </Note>
  );

  if (panel === "sign-in")
    return (
      <SignInPanel
        onDone={(ok) => {
          setPanel(null);
          if (ok) checkEditor();
        }}
      />
    );
  if (panel === "add" || (panel === "edit" && song))
    return (
      <SongForm
        songId={panel === "edit" ? song!.id : null}
        collections={page.collections}
        onDone={(id) => {
          setPanel(null);
          if (id) void fetchSongs().then(() => go(songPath(id)));
        }}
      />
    );

  if (songId && song)
    return (
      <Page style={{ "--scale": scale } as React.CSSProperties}>
        <TopBar>
          <BackButton onClick={() => go(listPath)}>‹ Songs</BackButton>
          <span className="flex-1" />
          {editor && <ActionButton onClick={() => setPanel("edit")}>Edit</ActionButton>}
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
        {offline}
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

  return (
    <Page>
      <header className="sticky top-0 z-2 flex flex-col gap-2.5 bg-bg pt-[calc(12px+env(safe-area-inset-top))] pb-2.5">
        <div className="flex items-baseline gap-2">
          <h1 className="font-title text-[20px] tracking-tight">Songs</h1>
          {/* a span in the title row is in the subtle colour and size, as the old .choir-title span was */}
          <span className="flex-1 text-fg-subtle text-meta" />
          {editor && <ActionButton onClick={() => setPanel("add")}>+ Add a song</ActionButton>}
        </div>
        <input
          className="h-10.5 w-full rounded-xl border border-line bg-surface px-3 py-0"
          type="search"
          aria-label="Search the songs"
          placeholder="Search titles and words"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {page.collections.some((c) => c.songIds.length) && (
          <nav
            className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Collections"
          >
            <Chip aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </Chip>
            {page.collections
              .filter((c) => c.songIds.length)
              .map((c) => (
                <Chip key={c.id} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                  {c.title}
                </Chip>
              ))}
          </nav>
        )}
      </header>
      {offline}
      {songId && !song && <Note>That song isn't here any more.</Note>}
      {page.songs.length === 0 ? (
        <Empty>No songs yet.</Empty>
      ) : (
        <ul
          className="m-0 list-none overflow-hidden rounded-2xl border border-line bg-surface p-0"
          aria-label="Songs"
        >
          {shown.map((s) => (
            <li key={s.id} className="not-first:border-t not-first:border-t-line">
              <a
                className="flex flex-col gap-0.5 px-3.5 py-3 text-inherit no-underline active:bg-surface-2"
                href={songPath(s.id)}
                data-testid="choir-song"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  go(songPath(s.id));
                }}
              >
                <span>{s.title}</span>
                <span className="truncate text-fg-subtle text-meta">{s.sections[0]?.lines[0]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {page.songs.length > 0 && !shown.length && (
        <Empty>No song has “{query.trim()}” in its title or words.</Empty>
      )}
      <p className="mt-7 text-center text-fg-subtle text-md">
        {shown.length < page.songs.length
          ? `${shown.length} of ${page.songs.length} songs`
          : `${page.songs.length} ${page.songs.length === 1 ? "song" : "songs"}`}
        {" · "}
        {account() ? (
          <>
            signed in as {account()!.name} ·{" "}
            <LinkButton onClick={() => void signOut().then(() => setEditor(null))}>
              Sign out
            </LinkButton>
          </>
        ) : (
          <LinkButton onClick={() => setPanel("sign-in")}>Sign in to add songs</LinkButton>
        )}
      </p>
    </Page>
  );
}

function SignInPanel({ onDone }: { onDone(ok: boolean): void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Page>
      <TopBar>
        <BackButton onClick={() => onDone(false)}>‹ Songs</BackButton>
      </TopBar>
      <Form
        aria-label="Sign in"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const problem = await signIn(ownServer(), name.trim(), password);
          setBusy(false);
          if (problem) return setError(problem);
          onDone(true);
        }}
      >
        <FormTitle>Sign in</FormTitle>
        {/* no styles of its own: the old .credit rule was the song page's alone (.song .credit) */}
        <p>With the church's account, to add songs.</p>
        <label className={labelClass}>
          User name
          <input
            className={fieldClass}
            autoComplete="username"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Password
          <input
            className={fieldClass}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <ErrorText>{error}</ErrorText>}
        <PrimaryButton disabled={busy}>{busy ? "Signing in…" : "Sign in"}</PrimaryButton>
      </Form>
    </Page>
  );
}

/** Adding a song, or (with `songId`) editing one: its whole record is fetched first, so what this page doesn't show is kept. */
function SongForm({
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

startOffline();
createRoot(document.getElementById("root")!).render(<Songs />);
