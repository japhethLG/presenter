// What every route of the songs page shares (pages.tsx): the songs, fetched once, the search and
// collection chosen on the list (kept while a song is open), and whether this phone may add and
// edit songs. Until there are songs to show, it says why instead of the route. Loaded with it: the
// page's stylesheet, and the offline copy (the last songs fetched are kept too).
import { Outlet, useRouter } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useState } from "react";
import { account, accountInfo, onSignedOut } from "../shared/data/sync.ts";
import { startOffline } from "../shared/platform/offline.ts";
import { usePage } from "../shared/routing/page.ts";
import { fetchSongs, type Kept, loadKept, type SongsPage } from "./data.ts";
import { Empty, Note, Page } from "./ui/Page.tsx";
import "../styles/songs.css";

interface SongsContext {
  page: SongsPage;
  kept: Kept;
  offline: boolean;
  /** Fetches the songs again (after an edit). */
  refetch(): Promise<void>;
  query: string;
  setQuery(query: string): void;
  /** The collection shown, or "all". */
  filter: string;
  setFilter(filter: string): void;
  /** Signed in, and allowed to add: the account whose songs these are; null otherwise. */
  editor: string | null;
  /** Whether the server has said so yet (or couldn't be reached). */
  editorKnown: boolean;
  /** Asks the server again (after signing in or out). */
  checkEditor(): void;
}

const Context = createContext<SongsContext | null>(null);

export function useSongs(): SongsContext {
  const songs = useContext(Context);
  if (!songs) throw new Error("useSongs is for the songs page's routes");
  return songs;
}

export function SongsLayout() {
  usePage("songs");
  const router = useRouter();
  useState(startOffline);
  // signed out while open: adding and editing ask to sign in again
  useEffect(() => onSignedOut(() => void router.invalidate()), [router]);
  const [kept, setKept] = useState(loadKept);
  const [state, setState] = useState<"loading" | "online" | "offline" | "missing">("loading");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [editor, setEditor] = useState<string | null>(null);
  const [editorKnown, setEditorKnown] = useState(false);

  const refetch = () =>
    fetchSongs()
      .then((fetched) => {
        if ("missing" in fetched) return setState("missing");
        setKept(fetched.kept);
        setState("online");
      })
      .catch(() => setState("offline"));
  const checkEditor = () => {
    if (!account()) {
      setEditor(null);
      setEditorKnown(true);
      return;
    }
    setEditorKnown(false);
    void accountInfo().then((info) => {
      setEditor(info?.songsPage ? info.name : null);
      setEditorKnown(true);
    });
  };

  useEffect(() => {
    void refetch();
    checkEditor();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === "missing")
    return (
      <Page>
        <Empty>There is no songs page on this site.</Empty>
      </Page>
    );
  if (!kept)
    return (
      <Page>
        <Empty>
          {state === "offline"
            ? "Can't reach the server, and the songs haven't been opened on this phone before."
            : "Loading…"}
        </Empty>
      </Page>
    );
  return (
    <Context.Provider
      value={{
        page: kept.page,
        kept,
        offline: state === "offline",
        refetch,
        query,
        setQuery,
        filter,
        setFilter,
        editor,
        editorKnown,
        checkEditor,
      }}
    >
      <Outlet />
    </Context.Provider>
  );
}

/** Offline: the songs shown are the ones kept, as of when. */
export function OfflineNote() {
  const { offline, kept } = useSongs();
  if (!offline) return null;
  return (
    <Note>
      Offline: the songs as of{" "}
      {new Date(kept.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
    </Note>
  );
}
