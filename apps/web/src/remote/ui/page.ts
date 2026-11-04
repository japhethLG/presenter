// The remote's pages' parts used on more than one of them: the bar on top, and a card in the middle.
import { cn } from "./cn.ts";
import { PANEL } from "./Panel.tsx";
import { EYEBROW } from "./text.ts";

/** The bar on top (TopBar.tsx, and Computers.tsx's page to choose a computer). */
export const TOP_BAR = [
  "sticky top-0 z-10 flex items-center gap-2 min-h-top pt-[env(safe-area-inset-top,0px)] pr-edge-r pb-0 pl-edge-l",
  "bg-[color-mix(in_srgb,var(--surface-1)_92%,transparent)] [backdrop-filter:blur(12px)] border-b border-b-line",
];
/** The name, in the bar on top (not on the narrowest phones). */
export const WORDMARK = "font-bold tracking-[-0.01em] narrowest:hidden";
/** "Remote", after the name (not on a phone). */
export const TOP_EYEBROW = cn(EYEBROW, "narrow:hidden");
/** The page of a card in the middle of the screen: pairing (PairScreen.tsx), choosing a computer (Computers.tsx). */
export const CARD_PAGE = "flex-1 grid place-items-center pt-gutter pr-edge-r pb-edge-b pl-edge-l";
/** The card: a panel (on Remote's phone layout, a panel's padding wins over the card's). */
export const CARD = cn(PANEL, "w-[min(400px,100%)] gap-3.5 p-5");
export const CARD_TITLE = "m-0 text-[20px] font-bold";
