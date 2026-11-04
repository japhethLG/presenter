import type { DesignFrame, TemplateLook } from "./designs.ts";
// The port's own data model. EasyWorship's tables map onto it in src/ew/.

/** A colour as CSS hex, `#rrggbb`. */
import type { Transition } from "./transitions.ts";

export type Color = string;

export interface SongSection {
  /** "Verse 1", "Chorus", …; empty when the lyrics have no label line. */
  label: string;
  lines: string[];
}

export interface Song {
  id: string;
  title: string;
  author: string;
  copyright: string;
  administrator: string;
  /** CCLI song number. */
  ccli: string;
  tags: string;
  sections: SongSection[];
  /** Recordings, rehearsal tracks, chord charts: web addresses, each with an optional label. */
  links?: SongLink[];
  /** Changed in this app: a later import of the same song must not overwrite it. */
  edited?: boolean;
}

export interface SongLink {
  /** What it is ("Recording", "Choir rehearsal"); empty to go by its site. */
  label: string;
  url: string;
}

export interface BibleBook {
  number: number;
  name: string;
  abbrev: string;
  /** Verse count of each chapter, chapter 1 first. */
  chapters: number[];
}

export interface VerseRef {
  book: number;
  chapter: number;
  verse: number;
}

export interface Verse extends VerseRef {
  text: string;
}

export type Fill =
  | { kind: "color"; color: Color }
  | { kind: "gradient"; angle: number; stops: { color: Color; at: number }[] }
  | { kind: "image"; file: string }
  | { kind: "video"; file: string; loop: boolean };

/** Positions and sizes are fractions of the slide (0–1), as in EasyWorship. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * EasyWorship's default font size (`\sdfsdef 131.22` in its text RTF), in
 * pixels of a 1920-wide slide: text starts at this size and shrinks to fit.
 */
export const DEFAULT_FONT_SIZE = 131.22;

export interface TextBox {
  rect: Rect;
  /** Fractions of the slide. */
  margins: { left: number; right: number; top: number; bottom: number };
  align: "left" | "center" | "right";
  fontSize: number | null;
  autoFit: boolean;
  shadow: boolean;
  outline: boolean;
  /** CSS colour; white when absent. */
  color?: string;
  /** A font family; the app's default (bold Tahoma, as EasyWorship) when absent. */
  font?: string;
  /** Where the lines sit in the box; the middle when absent. */
  valign?: "top" | "middle" | "bottom";
  /** Bold unless false (EasyWorship's text is bold); italic when true. */
  bold?: boolean;
  italic?: boolean;
  /** A box's own background (presentation text boxes), and its opacity 0–1. */
  fill?: Fill;
  fillOpacity?: number;
}

export type ThemeKind = "song" | "scripture" | "presentation";

export interface Theme {
  id: string;
  kind: ThemeKind;
  title: string;
  background: Fill | null;
  text: TextBox | null;
  /** The small line under the text: a song's copyright, a passage's reference. */
  caption: TextBox | null;
  /** Made or changed in this app: a later import of the same theme must not overwrite it. */
  edited?: boolean;
  /** A slide template's design and look (core/designs.ts); without one, its caption and text boxes lay slides out. */
  look?: TemplateLook;
  /** A slide template edited in LibreOffice: its file (a library path), and its layouts as read from its example slides (core/templateFile.ts). */
  file?: string;
  frames?: Partial<Record<SlideKind, DesignFrame>>;
}

/** One slide of a presentation: everything it shows is its own, not the theme's. */
/** What a slide is in a document's outline: its title, a section (I., II.), a point (A.) with its items, text of its own, a quotation, the closing. */
export type SlideKind = "title" | "section" | "point" | "text" | "quote" | "closing";

export interface PresentationSlide {
  label: string;
  /** Null: the slide has no background of its own. */
  background: Fill | null;
  /** A text's role on a slide made from a document (core/document.ts), so a template can lay it out again. */
  texts: { box: TextBox; lines: string[]; role?: "heading" | "body" | "section" }[];
  images: { rect: Rect; file: string }[];
  /** The slide's own transition in (EasyWorship's TransitionIn). */
  transition?: Transition;
  /** Go on to the next slide after this long (EasyWorship's SlideAdvance). */
  advanceMs?: number;
  /**
   * A document's page, drawn as a picture (core/pages.ts): a portrait page
   * fills the width and is scrolled and zoomed while it is live. `images`
   * holds the same picture whole, for versions without pages.
   */
  page?: { file: string; width: number; height: number };
  /** What a slide made from a document is, until it is written as a PowerPoint file (core/document.ts). */
  kind?: SlideKind;
  /**
   * The slide as LibreOffice drew it from the presentation's PowerPoint file:
   * a picture of the whole slide, and a small one for thumbnails. Shown
   * instead of its boxes, which stay for its words (the stage display, the
   * remote) and for where LibreOffice can't run.
   */
  drawn?: { file: string; thumb: string; width: number; height: number };
}

export interface Presentation {
  id: string;
  title: string;
  slides: PresentationSlide[];
  /** After the last slide, auto-advance goes back to the first. */
  looping: boolean;
  /** The document it was made from, kept in the library's media to download again. */
  source?: string;
  /** The template its slides were last laid out with (core/templates.ts). */
  templateId?: string;
}

/** What one slide says; the theme decides how it looks. */
export interface SlideContent {
  /** "Verse 1", "John 3:16", "Sky.jpg": shown on thumbnails, not on screen. */
  label: string;
  lines: string[];
  caption: string;
  /** A media item fills the slide instead of the theme's background. */
  media?: Fill;
  /** A video or page from another site (core/links.ts), played on the output by the site's own player. */
  embed?: { url: string; thumbnail?: string };
  /** A presentation slide: drawn from its own boxes instead of the theme's. */
  custom?: Pick<PresentationSlide, "background" | "texts" | "images" | "page" | "drawn">;
  transition?: Transition;
  advanceMs?: number;
}

export type ScheduleItem = {
  id: string;
  title: string;
  themeId?: string;
  /** A note for whoever runs the service ("Skip verse 3"), not shown on screen. */
  note?: string;
} & (
  | { type: "song"; songId: string }
  | { type: "scripture"; bibleId: string; passage: string }
  | { type: "media"; path: string }
  | { type: "presentation"; presentationId: string }
  /** A video or page on another site, played there (core/links.ts embedOf). */
  | { type: "embed"; url: string; thumbnail?: string }
);

/**
 * The item types this version knows. A schedule synced from a newer version
 * may hold others: they are kept, shown as needing that version, and never
 * crash an older one.
 */
export const ITEM_TYPES: readonly string[] = [
  "song",
  "scripture",
  "media",
  "presentation",
  "embed",
];
export const isKnownItem = (item: { type: string }) => ITEM_TYPES.includes(item.type);

/** A schedule item before it is added (no id yet). */
export type NewScheduleItem = ScheduleItem extends infer T
  ? T extends ScheduleItem
    ? Omit<T, "id">
    : never
  : never;

export interface Schedule {
  title: string;
  items: ScheduleItem[];
}
