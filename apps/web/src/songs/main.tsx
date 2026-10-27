// The choir's songs page: the songs of the collections an account has made
// public, to read on a phone, with their links. No sign-in. The last songs
// fetched are kept, so it works offline too.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { linkName, linkSite, type SongLink, type SongSection } from "@ewport/core";
import { startOffline } from "../offline.ts";
import "./songs.css";

interface ChoirSong { id: string; title: string; author: string; copyright: string; ccli: string; sections: SongSection[]; links: SongLink[] }
interface ChoirPage { account: string; collections: { id: string; title: string; songIds: string[] }[]; songs: ChoirSong[] }

const account = new URLSearchParams(location.search).get("u") ?? "";
const KEPT = `presenter.choir.${account}`;
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

function load(): { page: ChoirPage; at: number } | null {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "null");
  } catch {
    return null;
  }
}

function Choir() {
  const [kept, setKept] = useState(load);
  const [state, setState] = useState<"loading" | "online" | "offline" | "missing">("loading");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [songId, setSongId] = useState(() => decodeURIComponent(location.hash.slice(1)));
  const [scale, setScale] = useState(() => Number(localStorage.getItem("presenter.choir.scale")) || 1);

  useEffect(() => {
    void fetch(`api/public/songs?u=${encodeURIComponent(account)}`)
      .then(async (res) => {
        if (res.status === 404) return setState("missing");
        if (!res.ok) throw new Error(String(res.status));
        const page = (await res.json()) as ChoirPage;
        const next = { page, at: Date.now() };
        localStorage.setItem(KEPT, JSON.stringify(next));
        setKept(next);
        setState("online");
      })
      .catch(() => setState("offline"));
    const onHash = () => setSongId(decodeURIComponent(location.hash.slice(1)));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.title = kept ? `Songs · ${kept.page.account}` : "Songs";
  }, [kept]);
  const zoom = (by: number) => {
    const next = Math.min(2, Math.max(0.8, Math.round((scale + by) * 10) / 10));
    setScale(next);
    localStorage.setItem("presenter.choir.scale", String(next));
  };

  const page = kept?.page;
  const q = plain(query);
  const shown = useMemo(() => {
    if (!page) return [];
    const ids = filter === "all" ? null : new Set(page.collections.find((c) => c.id === filter)?.songIds ?? []);
    return page.songs.filter((s) => (!ids || ids.has(s.id)) && (!q || plain(s.title).includes(q) || s.sections.some((x) => x.lines.some((l) => plain(l).includes(q)))));
  }, [page, filter, q]);

  if (state === "missing") return <main className="choir"><p className="choir-empty">There is no songs page at this address.</p></main>;
  if (!page) return <main className="choir"><p className="choir-empty">{state === "offline" ? "Can't reach the server, and these songs haven't been opened on this phone before." : "Loading…"}</p></main>;

  const song = songId ? page.songs.find((s) => s.id === songId) : undefined;
  const offline = state === "offline" && (
    <p className="choir-note" role="status">Offline: the songs as of {new Date(kept!.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</p>
  );

  if (song)
    return (
      <main className="choir song" style={{ "--scale": scale } as React.CSSProperties}>
        <div className="song-head">
          <button type="button" className="back" onClick={() => (history.length > 1 ? history.back() : (location.hash = ""))}>‹ Songs</button>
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
        <div className="choir-title"><h1>Songs</h1><span>{page.account}</span></div>
        <input className="choir-search" type="search" aria-label="Search the songs" placeholder="Search titles and words" value={query} onChange={(e) => setQuery(e.target.value)} />
        {page.collections.length > 1 && (
          <nav className="choir-chips" aria-label="Collections">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
            {page.collections.map((c) => <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>{c.title}</button>)}
          </nav>
        )}
      </header>
      {offline}
      {page.songs.length === 0 ? (
        <p className="choir-empty">No songs are shared here yet.</p>
      ) : (
        <ul className="choir-list" aria-label="Songs">
          {shown.map((s) => (
            <li key={s.id}>
              <a href={`#${encodeURIComponent(s.id)}`} data-testid="choir-song">
                <span>{s.title}</span>
                <span className="first">{s.sections[0]?.lines[0]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {page.songs.length > 0 && !shown.length && <p className="choir-empty">No song has “{query.trim()}” in its title or words.</p>}
      <p className="choir-foot">{page.songs.length} {page.songs.length === 1 ? "song" : "songs"} shared by {page.account}</p>
    </main>
  );
}

startOffline();
createRoot(document.getElementById("root")!).render(<Choir />);
