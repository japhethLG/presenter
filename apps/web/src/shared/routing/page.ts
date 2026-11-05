// The site's pages: the operator (with the planner and sign-in), the songs page, the remote, and
// the output and stage windows. They are one router's routes (src/router.tsx), but each has a
// stylesheet of its own (its theme, its palette), loaded with its code. A document shows one of
// them: going from one to another loads the page afresh, so no page's styles stay on another.
import { redirect } from "@tanstack/react-router";
import { useLayoutEffect } from "react";

export type Page = "operator" | "songs" | "remote" | "output" | "stage";

/** The page this document shows (its styles loaded), once one has. */
let shown: Page | undefined;

/** A page's route's guard (its `beforeLoad`): another page's in this document, it loads afresh. */
export const ownDocument =
  (page: Page) =>
  ({ location }: { location: { publicHref: string } }) => {
    if (shown && shown !== page)
      throw redirect({ href: location.publicHref, reloadDocument: true });
  };

/** In a page's layout: this document shows it, its body with these classes (black, say). */
export function usePage(page: Page, bodyClass = "") {
  shown ??= page;
  useLayoutEffect(() => {
    document.body.className = bodyClass;
  }, [bodyClass]);
}
