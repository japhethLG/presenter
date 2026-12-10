// The operations that span domains: saving a song (the schedule shows its title), and deleting
// from the library, which asks about and takes off what the schedules and Live's tabs show of it.
import {
  mapLive,
  type Presentation,
  type ScheduleItem,
  type Song,
  type Theme,
} from "@presenter/core";
import { forgetMediaUrl } from "../../shared/platform/platform.ts";
import {
  docs,
  dropUnusedFiles,
  getAll,
  putAll,
  putDoc,
  remove,
  type Settings,
  type StoredMedia,
} from "../../shared/data/store.ts";
import type { Dialogs } from "./useDialogs.ts";
import type { Library } from "./useLibrary.ts";
import type { LiveTabs } from "./useLiveTabs.ts";
import type { ScheduleState } from "./useSchedule.ts";
import type { Slides } from "./useSlides.ts";
import type { SetStatus } from "./useStatus.ts";

/** Made again on every render, from that render's state (not a hook: it keeps none of its own). */
export function operatorActions({
  setSongs,
  themes,
  setPresentations,
  setMedia,
  setLinks,
  files,
  bibles,
  setBibles,
  setCollections,
  reload,
  dropFilesOf,
  schedule,
  saveSchedule,
  preview,
  setPreview,
  live,
  tabs,
  setTabs,
  editing,
  setEditing,
  setDeleting,
  themeOf,
  settings,
  saveSettings,
  setStatus,
}: Pick<
  Library,
  | "setSongs"
  | "themes"
  | "setPresentations"
  | "setMedia"
  | "setLinks"
  | "files"
  | "bibles"
  | "setBibles"
  | "setCollections"
  | "reload"
  | "dropFilesOf"
> &
  Pick<ScheduleState, "schedule" | "saveSchedule"> &
  Pick<LiveTabs, "preview" | "setPreview" | "live" | "tabs" | "setTabs"> &
  Pick<Dialogs, "editing" | "setEditing" | "setDeleting"> &
  Pick<Slides, "themeOf"> & {
    settings: Settings;
    saveSettings: (next: Settings) => void;
    setStatus: SetStatus;
  }) {
  // ---- songs

  async function saveSong(song: Song) {
    await putAll("songs", [song]);
    setSongs((list) =>
      [...list.filter((s) => s.id !== song.id), song].sort((a, b) =>
        a.title.localeCompare(b.title),
      ),
    );
    // schedule items show the song's title
    if (
      schedule.items.some(
        (x) => x.type === "song" && x.songId === song.id && x.title !== song.title,
      )
    )
      saveSchedule({
        ...schedule,
        items: schedule.items.map((x) =>
          x.type === "song" && x.songId === song.id ? { ...x, title: song.title } : x,
        ),
      });
    setEditing(null);
    setStatus(`Saved "${song.title}"`);
  }

  // ---- deleting from the library

  /** Where the schedules use something: "2 schedules", for a confirmation. */
  const scheduleUses = (uses: (x: ScheduleItem) => boolean) => {
    const n = docs("schedules").filter((s) => s.items.some(uses)).length;
    return n
      ? ` It is in ${n === 1 ? "a schedule" : `${n} schedules`}, which will show it as missing.`
      : "";
  };
  /** Something deleted while it is live is taken off the output: the confirmation says so. */
  const liveNote = (uses: (x: ScheduleItem) => boolean) =>
    live && uses(live.item)
      ? " It is live: deleting it takes it off the output."
      : Object.values(tabs.shown).some((x) => uses(x.item))
        ? " It is in one of Live's tabs: deleting it closes that tab."
        : "";
  // out of every tab it is in, not only the one on the output (Back would bring it back)
  const takeOff = (uses: (x: ScheduleItem) => boolean) =>
    setTabs((t) => mapLive(t, (x) => (uses(x.item) ? null : x)));

  async function deleteSongs(list: Song[]) {
    const ids = new Set(list.map((s) => s.id));
    const uses = (x: ScheduleItem) => x.type === "song" && ids.has(x.songId);
    if (!list.length) return;
    const what = list.length === 1 ? `"${list[0]!.title}"` : `${list.length} songs`;
    if (!confirm(`Delete ${what}?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    for (const s of list) await remove("songs", s.id);
    for (const c of docs("collections"))
      if (c.songIds.some((id) => ids.has(id)))
        putDoc("collections", c.id, { ...c, songIds: c.songIds.filter((id) => !ids.has(id)) });
    setCollections(docs("collections"));
    setSongs((all) => all.filter((s) => !ids.has(s.id)));
    if (preview && uses(preview.item)) setPreview(null);
    if (editing && ids.has(editing.song.id)) setEditing(null);
    setStatus(`Deleted ${what}`);
  }

  async function deleteLink(l: StoredMedia) {
    const uses = (x: ScheduleItem) => x.type === "embed" && x.url === l.url;
    if (!confirm(`Delete the link "${l.title}"?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    await remove("media", l.path);
    setLinks((all) => all.filter((x) => x.path !== l.path));
    setStatus(`Deleted the link "${l.title}"`);
  }

  const presentationUses = (p: Presentation) => (x: ScheduleItem) =>
    x.type === "presentation" && x.presentationId === p.id;
  /** What deleting a presentation would also do: take it off the output, leave schedules without it. */
  const deleteNotes = (p: Presentation) =>
    `${liveNote(presentationUses(p))}${scheduleUses(presentationUses(p))}`.trim();

  /**
   * Deletes a presentation, as asked (DeletePresentation.tsx): its file, the
   * document or PowerPoint file it was made from, is kept in Media,
   * Documents, when `keepFile`; else it goes with it.
   */
  async function deletePresentation(p: Presentation, keepFile: boolean) {
    const uses = presentationUses(p);
    setDeleting(null);
    takeOff(uses);
    let kept = "";
    const record =
      keepFile && p.source ? (await getAll("media")).find((m) => m.path === p.source) : undefined;
    if (record) {
      // under its own name; a name taken by another kept file gets a number
      const name = p.source!.split("/").pop()!;
      const taken = new Set(files.map((f) => f.path));
      let path = `Files/${name}`;
      for (let n = 2; taken.has(path); n++)
        path = `Files/${name.replace(/(\.[^.]+)?$/, ` (${n})$1`)}`;
      await putAll("media", [{ ...record, path }]);
      kept = path.split("/").pop()!;
    }
    await remove("presentations", p.id);
    await dropFilesOf(p);
    setPresentations((all) => all.filter((x) => x.id !== p.id));
    if (preview && uses(preview.item)) setPreview(null);
    if (kept) await reload();
    setStatus(
      kept
        ? `Deleted the presentation "${p.title}"; "${kept}" is kept in Media, under Documents`
        : `Deleted the presentation "${p.title}"`,
    );
  }

  async function deleteBible(id: string) {
    const bible = bibles.get(id);
    const record = (await getAll("bibles")).find((b) => b.id === id);
    if (!bible || !record) return;
    const uses = (x: ScheduleItem) => x.type === "scripture" && x.bibleId === id;
    if (!confirm(`Delete the Bible "${bible.name}"?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    await remove("bibles", id);
    await dropUnusedFiles([record.hash]);
    setBibles((all) => new Map([...all].filter(([k]) => k !== id)));
    if (settings.bibleId === id) saveSettings({ ...settings, bibleId: undefined });
    if (preview && uses(preview.item)) setPreview(null);
    setStatus(`Deleted the Bible "${bible.name}"`);
  }

  async function deleteMedia(path: string) {
    const name = path.split("/").pop()!;
    const uses = (x: ScheduleItem) => x.type === "media" && x.path === path;
    const background = (t: Theme | null) =>
      (t?.background?.kind === "image" || t?.background?.kind === "video") &&
      t.background.file === path;
    // shown, or the background of what is shown
    const onLive = (x: ScheduleItem) => uses(x) || background(themeOf(x));
    const inThemes = themes.filter(background).map((t) => `"${t.title}"`);
    const notes = [
      inThemes.length &&
        ` It is the background of ${inThemes.length === 1 ? "the theme" : "the themes"} ${inThemes.join(", ")}, which will have none.`,
      settings.logo === path && " It is the logo.",
      liveNote(onLive),
      scheduleUses(uses),
    ]
      .filter(Boolean)
      .join("");
    if (!confirm(`Delete "${name}"?${notes}`)) return;
    takeOff(onLive);
    const record = (await getAll("media")).find((m) => m.path === path);
    await remove("media", path);
    forgetMediaUrl(path);
    if (record) await dropUnusedFiles([record.hash]);
    if (settings.logo === path) saveSettings({ ...settings, logo: undefined });
    setMedia((all) => all.filter((m) => m !== path));
    if (preview && uses(preview.item)) setPreview(null);
    setStatus(`Deleted "${name}"`);
  }

  return {
    saveSong,
    deleteSongs,
    deleteLink,
    deleteNotes,
    deletePresentation,
    deleteBible,
    deleteMedia,
  };
}
