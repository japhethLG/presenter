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
      <main className="choir">
        <p className="choir-empty">There is no songs page on this site.</p>
      </main>
    );
  if (!page)
    return (
      <main className="choir">
        <p className="choir-empty">
          {state === "offline"
            ? "Can't reach the server, and the songs haven't been opened on this phone before."
            : "Loading…"}
        </p>
      </main>
    );

  const offline = state === "offline" && (
    <p className="choir-note" role="status">
      Offline: the songs as of{" "}
      {new Date(kept!.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
    </p>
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
      <main className="choir song" style={{ "--scale": scale } as React.CSSProperties}>
        <div className="song-head">
          <button type="button" className="back" onClick={() => go(listPath)}>
            ‹ Songs
          </button>
          <span className="spacer" />
          {editor && (
            <button type="button" className="choir-action" onClick={() => setPanel("edit")}>
              Edit
            </button>
          )}
          <span className="size" role="group" aria-label="Text size">
            <button type="button" aria-label="Smaller text" onClick={() => zoom(-0.1)}>
              A−
            </button>
            <button type="button" aria-label="Larger text" onClick={() => zoom(0.1)}>
              A+
            </button>
          </span>
        </div>
        {offline}
        <h1>{song.title}</h1>
        <p className="credit">{[song.author, song.copyright].filter(Boolean).join(" · ")}</p>
        {song.links.length > 0 && (
          <nav className="song-links" aria-label="Links">
            {song.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                {linkName(l)}
                {l.label.trim() && <span>{linkSite(l.url)}</span>}
              </a>
            ))}
          </nav>
        )}
        <div className="song-parts">
          {song.sections.map((s, i) => (
            <section key={i} className="song-part">
              {s.label && s.label !== song.sections[i - 1]?.label && <h2>{s.label}</h2>}
              <p>{s.lines.join("\n")}</p>
            </section>
          ))}
        </div>
      </main>
    );

  return (
    <main className="choir">
      <header className="choir-head">
        <div className="choir-title">
          <h1>Songs</h1>
          <span className="spacer" />
          {editor && (
            <button type="button" className="choir-action" onClick={() => setPanel("add")}>
              + Add a song
            </button>
          )}
        </div>
        <input
          className="choir-search"
          type="search"
          aria-label="Search the songs"
          placeholder="Search titles and words"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {page.collections.some((c) => c.songIds.length) && (
          <nav className="choir-chips" aria-label="Collections">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </button>
            {page.collections
              .filter((c) => c.songIds.length)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={filter === c.id}
                  onClick={() => setFilter(c.id)}
                >
                  {c.title}
                </button>
              ))}
          </nav>
        )}
      </header>
      {offline}
      {songId && !song && (
        <p className="choir-note" role="status">
          That song isn't here any more.
        </p>
      )}
      {page.songs.length === 0 ? (
        <p className="choir-empty">No songs yet.</p>
      ) : (
        <ul className="choir-list" aria-label="Songs">
          {shown.map((s) => (
            <li key={s.id}>
              <a
                href={songPath(s.id)}
                data-testid="choir-song"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  go(songPath(s.id));
                }}
              >
                <span>{s.title}</span>
                <span className="first">{s.sections[0]?.lines[0]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {page.songs.length > 0 && !shown.length && (
        <p className="choir-empty">No song has “{query.trim()}” in its title or words.</p>
      )}
      <p className="choir-foot">
        {shown.length < page.songs.length
          ? `${shown.length} of ${page.songs.length} songs`
          : `${page.songs.length} ${page.songs.length === 1 ? "song" : "songs"}`}
        {" · "}
        {account() ? (
          <>
            signed in as {account()!.name} ·{" "}
            <button
              type="button"
              className="link-button"
              onClick={() => void signOut().then(() => setEditor(null))}
            >
              Sign out
            </button>
          </>
        ) : (
          <button type="button" className="link-button" onClick={() => setPanel("sign-in")}>
            Sign in to add songs
          </button>
        )}
      </p>
    </main>
  );
}

function SignInPanel({ onDone }: { onDone(ok: boolean): void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="choir">
      <div className="song-head">
        <button type="button" className="back" onClick={() => onDone(false)}>
          ‹ Songs
        </button>
      </div>
      <form
        className="choir-form"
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
        <h1>Sign in</h1>
        <p className="credit">With the church's account, to add songs.</p>
        <label>
          User name
          <input
            autoComplete="username"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="choir-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="choir-primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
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
      <main className="choir">
        <div className="song-head">
          <button type="button" className="back" onClick={() => onDone(null)}>
            ‹ Back
          </button>
        </div>
        {error ? (
          <p className="choir-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="choir-empty">Opening the song…</p>
        )}
      </main>
    );
  return (
    <main className="choir">
      <div className="song-head">
        <button type="button" className="back" onClick={() => onDone(null)}>
          ‹ {songId ? "Back" : "Songs"}
        </button>
      </div>
      <form
        className="choir-form"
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
        <h1>{songId ? "Edit the song" : "Add a song"}</h1>
        <label>
          Title
          <input required value={form.title} onChange={set("title")} />
        </label>
        <label>
          Author
          <input value={form.author} onChange={set("author")} />
        </label>
        <label>
          Copyright
          <input value={form.copyright} onChange={set("copyright")} />
        </label>
        <label>
          Lyrics
          <span className="choir-hint">
            A label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide.
          </span>
          <textarea
            rows={12}
            value={form.lyrics}
            onChange={set("lyrics")}
            placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"}
          />
        </label>
        <fieldset className="choir-fieldset">
          <legend>Links</legend>
          {links.map((l, i) => (
            <div key={i} className="choir-link-row">
              <input
                aria-label={`Link ${i + 1} label`}
                placeholder="Label"
                value={l.label}
                onChange={(e) => setLink(i, { label: e.target.value })}
              />
              <input
                aria-label={`Link ${i + 1} address`}
                placeholder="youtube.com/…"
                value={l.url}
                onChange={(e) => setLink(i, { url: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Remove link ${i + 1}`}
                onClick={() => setLinks(links.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="link-button"
            onClick={() => setLinks([...links, { label: "", url: "" }])}
          >
            + Add a link
          </button>
        </fieldset>
        {collections.length > 0 && (
          <fieldset className="choir-fieldset">
            <legend>Collections</legend>
            {collections.map((c) => (
              <label key={c.id} className="choir-check">
                <input
                  type="checkbox"
                  checked={inCollections.has(c.id)}
                  onChange={() => toggle(c.id)}
                />{" "}
                {c.title}
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p className="choir-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="choir-primary" disabled={busy}>
          {busy ? (whole || !songId ? "Saving…" : "Opening…") : songId ? "Save" : "Add the song"}
        </button>
      </form>
    </main>
  );
}

startOffline();
createRoot(document.getElementById("root")!).render(<Songs />);
