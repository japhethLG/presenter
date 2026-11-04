// The classes the song and theme editors share (they take the library's place).

/** The editor's panel: an accent line along its top (`Panel as="form"`). */
export const EDITOR = "border-t-2 border-t-accent";

/** Its body, a grid: each editor gives its columns. */
export const EDITOR_BODY = "flex-1 min-h-0 grid gap-4 p-3";

/** Its bottom bar: Delete, then Cancel and Save at the end. layout.mjs finds it by `data-slot="editor-foot"`. */
export const EDITOR_FOOT =
  "flex-none flex items-center gap-2 h-12 px-3 border-t border-t-surface-0";
