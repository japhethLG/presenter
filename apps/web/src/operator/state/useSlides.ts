// Slides and themes for an item: what each schedule item shows, and what Preview and Live show.
import { useCallback, useMemo } from "react";
import {
  embedSlide,
  mediaSlide,
  parsePassage,
  passageVerses,
  presentationSlides,
  scriptureSlides,
  songSlides,
  themesOf,
  type HistoryEntry,
  type ScheduleItem,
  type SlideContent,
  type Theme,
} from "@presenter/core";
import type { Settings } from "../../shared/data/store.ts";
import type { Library } from "./useLibrary.ts";
import type { LiveTabs } from "./useLiveTabs.ts";

export function useSlides({
  songs,
  bibles,
  presentations,
  themes,
  settings,
  history,
  preview,
  live,
}: Pick<Library, "songs" | "bibles" | "presentations" | "themes"> &
  Pick<LiveTabs, "preview" | "live"> & { settings: Settings; history: HistoryEntry[] }) {
  const currentSlides = useCallback(
    (item: ScheduleItem | undefined): SlideContent[] => {
      if (!item) return [];
      switch (item.type) {
        case "song": {
          const song = songs.find((s) => s.id === item.songId);
          return song ? songSlides(song) : [];
        }
        case "scripture": {
          const bible = bibles.get(item.bibleId);
          const passage = bible && parsePassage(item.passage, bible.books);
          return bible && passage
            ? scriptureSlides(passageVerses(passage, bible.bookVerses), bible.books, bible.abbrev)
            : [];
        }
        case "media":
          return [mediaSlide(item.path)];
        case "presentation": {
          const p = presentations.find((x) => x.id === item.presentationId);
          return p ? presentationSlides(p) : [];
        }
        case "embed":
          return [embedSlide(item.url, item.title, item.thumbnail)];
        // a type from a newer version: nothing this one can show
        default:
          return [];
      }
    },
    [songs, bibles, presentations],
  );

  /** An item's slides; one from the history whose song, passage or file is gone shows the words it showed then. */
  const slidesOf = useCallback(
    (item: ScheduleItem | undefined): SlideContent[] => {
      const now = currentSlides(item);
      if (now.length || !item?.id.startsWith("history:")) return now;
      const entry = history.find((e) => `history:${e.id}` === item.id);
      return entry
        ? entry.slides.map((s) => ({ label: s.label, lines: s.lines, caption: s.caption }))
        : [];
    },
    [currentSlides, history],
  );

  const themeOf = useCallback(
    (item: ScheduleItem | undefined): Theme | null => {
      if (!item) return null;
      const kind = item.type === "scripture" ? "scripture" : "song";
      const id =
        item.themeId ?? (kind === "song" ? settings.songThemeId : settings.scriptureThemeId);
      return themes.find((t) => t.id === id) ?? themesOf(kind, themes)[0]!;
    },
    [themes, settings],
  );

  const songOf = (item: ScheduleItem | undefined) =>
    item?.type === "song" ? songs.find((s) => s.id === item.songId) : undefined;
  const previewSong = songOf(preview?.item);
  const previewPresentation =
    preview?.item.type === "presentation"
      ? presentations.find(
          (p) => p.id === (preview.item as { presentationId: string }).presentationId,
        )
      : undefined;
  const previewSlides = useMemo(() => slidesOf(preview?.item), [preview, slidesOf]);
  const liveSlides = useMemo(() => slidesOf(live?.item), [live, slidesOf]);

  return {
    currentSlides,
    slidesOf,
    themeOf,
    songOf,
    previewSong,
    previewPresentation,
    previewSlides,
    liveSlides,
  };
}

export type Slides = ReturnType<typeof useSlides>;
