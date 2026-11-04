// The classes the document dialogs share (importing a document or a lyric sheet, the slides and
// verses AI makes of one), and the fields and checkboxes the editors have too (docs/styling.md).
import { BG_CLEAR, cn } from "../../shared/ui/index.ts";

/** A labelled field (`<label>`, the old `.field`): its small label over the control. */
export const FIELD_LABEL = "flex flex-col gap-1 text-fg-muted text-xs font-medium";

/** A short field's control (the old `.field.small input`). */
export const SMALL_INPUT = "w-19";

/** A checkbox and its words (`<label>`, the old `.check`). */
export const CHECK = "flex items-center gap-1.5 text-md text-fg cursor-pointer";

/** What went wrong, under a form (the old `.form-error`). */
export const FORM_ERROR = "text-danger text-sm";

/** A choice of a few (the old `.segmented`, `role="radiogroup"`). */
export const SEGMENTED = "flex p-0.5 gap-0.5 rounded-sm bg-field border border-line-strong";

/**
 * One choice of it (`.segmented button`, at the document import's size), on a Button: no border,
 * clear until pointed at. The chosen one stays so under the pointer and pressed (its rule
 * outranked the button's hover and pressed ones).
 */
export const SEGMENT = cn(
  "h-6.5 py-0 px-2.5 border-0 border-none border-current text-fg-muted text-md",
  BG_CLEAR,
  "aria-checked:bg-surface-4 aria-checked:bg-position-[initial] aria-checked:text-fg",
  "aria-checked:enabled:hover:bg-surface-4 aria-checked:enabled:active:bg-surface-4",
);

/** The import dialogs' size (DocumentImport, LyricSheetImport). */
export const DOCUMENT_DIALOG = "w-[min(760px,94vw)] max-h-[min(720px,92vh)]";

/** Their body: what the file makes, scrolling when it is long. */
export const DOCUMENT_BODY = "flex-1 min-h-0 overflow-auto py-3 px-4 flex flex-col gap-2.5";

/** "Reading…", or why the file can't be read, in the body's place. */
export const DOCUMENT_NOTE = "p-4";

/** A list of things to keep or leave, a line each. */
export const DOCUMENT_LIST =
  "list-none m-0 p-0 flex flex-col border border-line rounded-md [&_li+li]:border-t [&_li+li]:border-t-line";

/** A line of it: the checkbox, the thing's name, and more about it. Over `.check`. */
export const DOCUMENT_CHECK = "flex items-center gap-2 py-1.5 px-2.5 min-w-0";

/** The thing's name, in full; tests find it by `data-slot="document-item-title"`. */
export const DOCUMENT_ITEM_TITLE = "flex-none text-fg";

/** More about it (`.muted`), ending in "…" when it doesn't fit. */
export const DOCUMENT_ITEM_MORE =
  "text-fg-muted min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-sm";

/** Slides as cards: each keeps the slide's shape, however many there are (the dialog scrolls, not the cards). */
export const DOCUMENT_SLIDES =
  "list-none m-0 p-0 grid grid-cols-[repeat(auto-fill,172px)] auto-rows-max gap-y-3 gap-x-2.5";
export const DOCUMENT_SLIDE = "flex flex-col gap-1 min-w-0";
export const CARD_SLIDE =
  "aspect-[16/9] rounded-sm overflow-hidden [box-shadow:0_0_0_1px_var(--border-strong)]";

/** The dialogs that ask Claude (DocumentSlides, and the slide template by AI): a fixed size. */
export const PLAN_DIALOG = "w-[min(780px,94vw)] h-[min(720px,92vh)]";

/** Their body, scrolling. */
export const PLAN_BODY = "flex-1 min-h-0 overflow-auto py-3.5 px-4 flex flex-col gap-3";

/** Controls side by side in it. */
export const PLAN_ROW = "flex items-center gap-2.5";

/** A part of what Claude made (the slides, the passages, the songs; the outline). */
export const PLAN_SECTION = "flex flex-col gap-1.5";

/** The document's text, pasted: the room left. */
export const PLAN_TEXT = "flex-1 min-h-[220px] resize-none p-2.5";

/** A few lines to type (a description, feedback). */
export const PLAN_TEXT_SHORT = "flex-none min-h-[72px] h-[72px] resize-none p-2.5";
