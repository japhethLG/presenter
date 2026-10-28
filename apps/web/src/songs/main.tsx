// The songs page: every song of the church's library, to read on a phone,
// filtered by collection, with each song's links. No sign-in to read it; the
// church's account can sign in here to add songs. Its own addresses: /songs,
// and /songs/<song> for a song. The last songs fetched are kept, so it works
// offline too.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { cleanLinks, linkName, linkSite, textToSections, type Song, type SongLink, type SongSection } from "@ewport/core";
import { startOffline } from "../offline.ts";
import { account, accountInfo, ownServer, sendSong, signIn, signOut } from "../sync.ts";
import "./songs.css";

interface PageSong { id: string; title: string; author: string; copyright: string; ccli: string; sections: SongSection[]; links: SongLink[] }
interface SongsPage { account: string; collections: { id: string; title: string; songIds: string[] }[]; songs: PageSong[] }

const KEPT = "presenter.songs-page";
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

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
  const [scale, setScale] = useState(() => Number(localStorage.getItem("presenter.choir.scale")) || 1);
  const [panel, setPanel] = useState<"sign-in" | "add" | null>(null);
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
  const checkEditor = () => void accountInfo().then((info) => setEditor(info?.songsPage ? info.name : null));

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
    const ids = filter === "all" ? null : new Set(page.collections.find((c) => c.id === filter)?.songIds ?? []);
    return page.songs.filter((s) => (!ids || ids.has(s.id)) && (!q || plain(s.title).includes(q) || s.sections.some((x) => x.lines.some((l) => plain(l).includes(q)))));
  }, [page, filter, q]);

  if (state === "missing") return <main className="choir"><p className="choir-empty">There is no songs page on this site.</p></main>;
  if (!page) return <main className="choir"><p className="choir-empty">{state === "offline" ? "Can't reach the server, and the songs haven't been opened on this phone before." : "Loading…"}</p></main>;

  const offline = state === "offline" && (
    <p className="choir-note" role="status">Offline: the songs as of {new Date(kept!.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</p>
  );

  if (panel === "sign-in") return <SignInPanel onDone={(ok) => (setPanel(null), ok && checkEditor())} />;
  if (panel === "add")
    return (
      <AddSong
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
          <button type="button" className="back" onClick={() => go(listPath)}>‹ Songs</button>
          <span className="spacer" />
          <span className="size" role="group" aria-label="Text size">
            <button type="button" aria-label="Smaller text" onClick={() => zoom(-0.1)}>A−</button>
            <button type="button" aria-label="Larger text" onClick={() => zoom(0.1)}>A+</button>
          </span>
        </div>
        {offline}
        <h1>{song.title}</h1>
        <p className="credit">{[song.author, song.copyright, song.ccli && `CCLI ${song.ccli}`].filter(Boolean).join(" · ")}</p>
        {song.links.length > 0 && (
          <nav className="song-links" aria-label="Links">
            {song.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{linkName(l)}{l.label.trim() && <span>{linkSite(l.url)}</span>}</a>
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
          {editor && <button type="button" className="choir-action" onClick={() => setPanel("add")}>+ Add a song</button>}
        </div>
        <input className="choir-search" type="search" aria-label="Search the songs" placeholder="Search titles and words" value={query} onChange={(e) => setQuery(e.target.value)} />
        {page.collections.length > 0 && (
          <nav className="choir-chips" aria-label="Collections">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
            {page.collections.map((c) => <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>{c.title}</button>)}
          </nav>
        )}
      </header>
      {offline}
      {songId && !song && <p className="choir-note" role="status">That song isn't here any more.</p>}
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
      {page.songs.length > 0 && !shown.length && <p className="choir-empty">No song has “{query.trim()}” in its title or words.</p>}
      <p className="choir-foot">
        {shown.length < page.songs.length ? `${shown.length} of ${page.songs.length} songs` : `${page.songs.length} ${page.songs.length === 1 ? "song" : "songs"}`}
        {" · "}
        {account() ? (
          <>signed in as {account()!.name} · <button type="button" className="link-button" onClick={() => void signOut().then(() => setEditor(null))}>Sign out</button></>
        ) : (
          <button type="button" className="link-button" onClick={() => setPanel("sign-in")}>Sign in to add songs</button>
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
      <div className="song-head"><button type="button" className="back" onClick={() => onDone(false)}>‹ Songs</button></div>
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
        <label>User name<input autoComplete="username" required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="choir-error" role="alert">{error}</p>}
        <button type="submit" className="choir-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

function AddSong({ collections, onDone }: { collections: SongsPage["collections"]; onDone(id: string | null): void }) {
  const [song, setSong] = useState({ title: "", author: "", copyright: "", ccli: "", lyrics: "", link: "", collection: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof song) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setSong({ ...song, [k]: e.target.value });
  return (
    <main className="choir">
      <div className="song-head"><button type="button" className="back" onClick={() => onDone(null)}>‹ Songs</button></div>
      <form
        className="choir-form"
        aria-label="Add a song"
        onSubmit={async (e) => {
          e.preventDefault();
          const sections = textToSections(song.lyrics);
          const links = cleanLinks(song.link.trim() ? [{ label: "", url: song.link }] : []);
          if (!song.title.trim() || !sections.length) return setError("A song needs a title and some lyrics.");
          if (links.problem) return setError(`${links.problem}.`);
          const made: Song = { id: `song-${crypto.randomUUID()}`, title: song.title.trim(), author: song.author.trim(), copyright: song.copyright.trim(), administrator: "", ccli: song.ccli.trim(), tags: "", sections, links: links.links, edited: true };
          const into = collections.find((c) => c.id === song.collection);
          setBusy(true);
          try {
            await sendSong(made, into && { ...into, songIds: [...into.songIds, made.id] });
            onDone(made.id);
          } catch (err) {
            setError(`Not saved: ${(err as Error).message || "can't reach the server"}`);
            setBusy(false);
          }
        }}
      >
        <h1>Add a song</h1>
        <label>Title<input required value={song.title} onChange={set("title")} /></label>
        <label>Author<input value={song.author} onChange={set("author")} /></label>
        <div className="choir-form-row">
          <label>Copyright<input value={song.copyright} onChange={set("copyright")} /></label>
          <label>CCLI number<input value={song.ccli} onChange={set("ccli")} inputMode="numeric" /></label>
        </div>
        <label>
          Lyrics
          <span className="choir-hint">A label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide.</span>
          <textarea rows={12} value={song.lyrics} onChange={set("lyrics")} placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"} />
        </label>
        <label>Link<input value={song.link} onChange={set("link")} placeholder="A recording, e.g. youtube.com/…" /></label>
        {collections.length > 0 && (
          <label>
            Collection
            <select value={song.collection} onChange={set("collection")}>
              <option value="">None</option>
              {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        )}
        {error && <p className="choir-error" role="alert">{error}</p>}
        <button type="submit" className="choir-primary" disabled={busy}>{busy ? "Saving…" : "Add the song"}</button>
      </form>
    </main>
  );
}

startOffline();
createRoot(document.getElementById("root")!).render(<Songs />);
