/**
 * A button of a bar (the top bar, the Heard strip): a ghost Button with words, a little narrower.
 * With its popover open, it stays lit; pressed then, it shows the press (the old `button:active`
 * outranked the open state).
 */
export const BAR_BUTTON = [
  "px-2",
  "aria-expanded:bg-surface-3 aria-expanded:bg-position-[initial] aria-expanded:text-fg",
  "aria-expanded:enabled:active:bg-surface-4",
].join(" ");
