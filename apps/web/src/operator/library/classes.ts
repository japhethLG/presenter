// Class strings the library's tabs share (docs/styling.md).

/** What scrolls in a tab, under its toolbar. */
export const BODY = "flex-1 min-h-0 overflow-auto flex flex-col";

/** A tab's toolbar (tests find it by `data-slot="library-toolbar"`). */
export const TOOLBAR = "flex-none flex items-center gap-2 py-2 px-3 border-b border-b-surface-0";

/** The search field in a toolbar, taking the room left. */
export const SEARCH = "flex-1 min-w-40";

/** A count in a toolbar, on its muted text. */
export const COUNT = "whitespace-nowrap tabular-nums";

/** A quiet line of help, or what an empty list says; `HINT_WARN` when it's a problem. */
export const HINT = "text-fg-subtle py-2 px-3 text-sm";
export const HINT_WARN = "text-warn";

/** The grid of cards (media, presentations, themes). */
export const CARD_GRID =
  "list-none m-0 p-3 grid grid-cols-[repeat(auto-fill,168px)] gap-y-4 gap-x-3";
