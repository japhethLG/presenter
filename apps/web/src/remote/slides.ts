// The slides, kept as they came.
import type { SlideContent, Theme } from "@presenter/core";
import type { RemoteSlides } from "@presenter/protocol";

/**
 * The panels' slides as they came, by key: the state leaves them out once sent,
 * so they're kept here as each state arrives (before any panel shows them: one
 * shown later, the speaker view, Preview on a phone, finds them too).
 */
const slidesKept = new Map<string, { slides: SlideContent[]; theme: Theme | null }>();
export function keepSlides(s: RemoteSlides | undefined) {
  if (!s?.slides) return;
  slidesKept.delete(s.key);
  slidesKept.set(s.key, { slides: s.slides, theme: s.theme ?? null });
  // the latest few: what Live and Preview showed lately
  while (slidesKept.size > 24) slidesKept.delete(slidesKept.keys().next().value!);
}
const NONE = { slides: [] as SlideContent[], theme: null as Theme | null };
export const useSlides = (s: RemoteSlides | undefined) => (s && slidesKept.get(s.key)) || NONE;
