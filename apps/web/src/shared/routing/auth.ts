// Signed-in routes (src/router.tsx): the sign-in guard, and where to go after signing in;
// docs/architecture.md, "Pages and their addresses".
import { redirect } from "@tanstack/react-router";
import { account, isDesktop } from "../data/account.ts";
import { siteRoot } from "./paths.ts";

/** Signed in to an account here; the desktop app works without one, so always so there. */
export const signedIn = () => isDesktop || account() !== null;

/**
 * Where to go after signing in, from a `redirect` search parameter: an address of this site, as
 * the browser shows it (/presenter/plan, /presenter/songs/new). Anything else (another site's
 * address, //host, a full URL) is ignored for the site's root.
 */
export function safeRedirect(value: unknown): string {
  const root = siteRoot();
  if (typeof value !== "string" || !value.startsWith(root)) return root;
  if (value.startsWith("//") || value.startsWith("/\\")) return root;
  return value;
}

/** An address of this site (from `safeRedirect`) as the router's path: /presenter/plan is /plan. */
export const routePath = (href: string) => `/${href.slice(siteRoot().length)}`;

/**
 * A route's guard (its `beforeLoad`): signed out, it goes to the sign-in route `to` ("/sign-in",
 * "/songs/sign-in"), which comes back to this address after. Only this device's sign-in is
 * checked, not the server: the pages open offline too.
 */
export function requireAccount(to: "/sign-in" | "/songs/sign-in") {
  return ({ location }: { location: { publicHref: string } }) => {
    if (signedIn()) return;
    throw redirect({ to, search: { redirect: location.publicHref }, replace: true });
  };
}
