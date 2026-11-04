/**
 * Class strings shared by the components, and the small text styles features apply themselves.
 *
 * Some declarations are arbitrary properties (a whole `transition` or `font` shorthand) rather
 * than Tailwind's own utilities, because those set different longhands and the computed style has to
 * stay what the hand-written CSS gave (docs/styling.md).
 */

/**
 * `font: inherit`, at zero specificity: Tailwind sorts a `font` shorthand after `text-md` and
 * `font-medium`, so at normal specificity it would undo them; under `:where()` they win.
 */
export const FONT_INHERIT = "[:where(&)]:[font:inherit]";

/**
 * `background: transparent` (or `none`), as the old CSS wrote it. The build minifies that to
 * `background: 0 0`, which leaves background-position at `0px 0px` rather than the initial
 * `0% 0%`, and the look comparison sees it, so the translation keeps it. A state whose old rule
 * set another `background` (hover, pressed) puts the position back with `bg-position-[initial]`,
 * as BUTTON_BASE's hover and pressed states do.
 */
export const BG_CLEAR = "bg-transparent bg-position-[0_0]";

/** A labelled field: a `<label>` with its small label over the control (the old `.field`). */
export const FIELD_LABEL = "flex flex-col gap-1 text-fg-muted text-xs font-medium";

/** A checkbox and its words: a `<label>` around a Checkbox (the old `.check`). */
export const CHECK_LABEL = "flex items-center gap-1.5 text-md text-fg cursor-pointer";

/** Text styles for any element. */
export const TEXT = {
  /** Secondary text: `.muted`. */
  muted: "text-fg-muted text-sm",
  /** A small uppercase label over a group: `.eyebrow` (or the Eyebrow component, which tests find). */
  eyebrow: "text-xs font-semibold tracking-[0.06em] uppercase text-fg-subtle whitespace-nowrap",
} as const;
