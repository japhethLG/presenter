// The songs page's routes (src/router.tsx), under /songs: the list, a song, and, signed in with
// the church's account, adding and editing songs. Reading needs no sign-in.
import { getRouteApi, Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { safeRedirect } from "../shared/routing/auth.ts";
import { SignInPanel } from "./SignIn.tsx";
import { SongForm } from "./SongForm.tsx";
import { SongList } from "./SongList.tsx";
import { useSongs } from "./SongsLayout.tsx";
import { SongView } from "./SongView.tsx";

export { SongsLayout } from "./SongsLayout.tsx";

export const SongListPage = () => <SongList />;

const song = getRouteApi("/songs/$songId");
export function SongPage() {
  return <SongView songId={song.useParams().songId} />;
}

const signIn = getRouteApi("/songs/sign-in");
export function SongsSignInPage() {
  const then = safeRedirect(signIn.useSearch().redirect);
  const navigate = signIn.useNavigate();
  const { checkEditor } = useSongs();
  return (
    <SignInPanel
      onDone={(ok) => {
        if (!ok) return void navigate({ to: "/songs", replace: true });
        checkEditor();
        void navigate({ href: then, replace: true });
      }}
    />
  );
}

/** Adding and editing are for an account that lets this page do so: anyone else goes back to the list. */
function Permitted({ children }: { children: ReactNode }) {
  const { editor, editorKnown } = useSongs();
  if (editorKnown && !editor) return <Navigate to="/songs" replace />;
  return children;
}

const newSong = getRouteApi("/songs/new");
export function NewSongPage() {
  const navigate = newSong.useNavigate();
  const { page, refetch } = useSongs();
  return (
    <Permitted>
      <SongForm
        songId={null}
        collections={page.collections}
        onDone={(id) => {
          if (!id) return void navigate({ to: "/songs", replace: true });
          void refetch().then(() =>
            navigate({ to: "/songs/$songId", params: { songId: id }, replace: true }),
          );
        }}
      />
    </Permitted>
  );
}

const editSong = getRouteApi("/songs/$songId/edit");
export function EditSongPage() {
  const { songId } = editSong.useParams();
  const navigate = editSong.useNavigate();
  const { page, refetch } = useSongs();
  const found = page.songs.find((s) => s.id === songId);
  // not on the page (any more): the song's address says so
  if (!found) return <Navigate to="/songs/$songId" params={{ songId }} replace />;
  return (
    <Permitted>
      <SongForm
        songId={found.id}
        collections={page.collections}
        onDone={(id) => {
          const back = () => navigate({ to: "/songs/$songId", params: { songId }, replace: true });
          if (!id) return void back();
          void refetch().then(back);
        }}
      />
    </Permitted>
  );
}
