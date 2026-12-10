import type { EwBible, NewScheduleItem, Presentation, Song, Theme } from "@presenter/core";
import type { Collection, Settings, StoredMedia } from "../../shared/data/store.ts";

export type NewItem = NewScheduleItem;

/** What edits a kind of file here, and what draws a deck's slides (useCompanion officeApps). */
export interface OfficeApps {
  editor(kind: "pptx" | "docx"): string;
  drawer: string;
}

export interface LibraryProps {
  songs: Song[];
  bibles: Map<string, EwBible>;
  media: string[];
  themes: Theme[];
  presentations: Presentation[];
  settings: Settings;
  collections: Collection[];
  onSaveCollection(collection: Collection): void;
  onDeleteCollection(collection: Collection): void;
  /** Show in Preview. */
  onPreview(item: NewItem): void;
  onAdd(item: NewItem): void;
  /** Adds several, in order. */
  onAddAll(items: NewItem[]): void;
  onSetDefaultTheme(theme: Theme): void;
  /** The default Bible (its abbreviation), and making another one so. */
  defaultBible: string | undefined;
  onSetDefaultBible(id: string): void;
  onApplyTheme(theme: Theme): void;
  /** Absent in the planner: the logo is the output's. */
  onSetLogo?(path: string): void;
  /** Opens the song editor; null for a new song. */
  onEditSong(song: Song | null): void;
  /** Opens the theme editor on a theme, or on a new one of a kind. */
  onEditTheme(theme: Theme | "song" | "scripture" | "presentation"): void;
  /** Opens the dialog that makes a slide template from a description, by AI. */
  onTemplateByAi(): void;
  /** A slide template, open in LibreOffice; a new one is a copy of the default one. */
  onEditTemplate(template: Theme | "new"): void;
  onRenameTemplate(template: Theme): void;
  /** A slide template from a presentation's look, opened in the theme editor. */
  onTemplateFrom(presentation: Presentation): void;
  onCopyTheme(theme: Theme): void;
  onDeleteSongs(songs: Song[]): void;
  onDeletePresentation(presentation: Presentation): void;
  /** Opens a presentation's file in LibreOffice (a new one's too): a deck's PowerPoint file, or the document its pages show. */
  onEditPresentation(presentation: Presentation): void;
  /** A deck drawn by LibreOffice: one made before that was, or one it couldn't draw then. */
  onDrawPresentation(presentation: Presentation): void;
  /** What edits and draws files here: PowerPoint and Word through the companion, where it can, else LibreOffice. */
  officeApps: OfficeApps;
  onRenamePresentation(presentation: Presentation): void;
  onNewPresentation(): void;
  /** Saves a presentation's file to the computer. */
  onDownloadOriginal(presentation: Presentation): void;
  /** Documents kept from deleted presentations (Media, Documents), and what can be done with them. */
  files: StoredMedia[];
  onDownloadFile(path: string): void;
  onImportFile(path: string): void;
  /** Slides and verses by AI from a library file (a document kept with its pages, or in Documents). */
  onAiFromFile(path: string): void;
  onDeleteFile(path: string): void;
  onDeleteBible(id: string): void;
  onDeleteMedia(path: string): void;
  onDeleteTheme(theme: Theme): void;
  /** Adds pictures and videos to the library; resolves to their paths. */
  onUploadMedia(files: File[]): Promise<string[]>;
  /** Videos and pages on other sites in the library, and what each adds to the schedule. */
  links: StoredMedia[];
  linkItem(link: StoredMedia): NewItem;
  /** Downloads a picture or video at a link into the library; resolves to its path. */
  onDownloadLink(url: string): Promise<string | null>;
  onAddLink(url: string, title: string): Promise<StoredMedia | null>;
  onDeleteLink(link: StoredMedia): void;
  /** Opens the theme editor on a new theme with this picture or video as its background. */
  onNewThemeWith(kind: "song" | "scripture", path: string): void;
  /** Open the file pickers for EasyWorship files and profile folders. */
  onImport(): void;
  onImportFolder(): void;
  /** Opens the file picker for lyric sheets, which become songs. */
  onImportLyrics(): void;
  /** Kept mounted but out of sight while an editor has its place, so its tab and search survive. */
  hidden?: boolean;
}
