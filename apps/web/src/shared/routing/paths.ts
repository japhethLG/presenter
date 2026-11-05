// Where the site is, for the router and links between pages. Nothing else is imported (but a
// type): the remote, which Presenter Companion serves alone on the local network, loads no more
// than it.
import type { LocationRewrite } from "@tanstack/react-router";

/**
 * The site's root folder, ending in "/": "/" in development, the tests, the desktop app and
 * Presenter Companion, and "/presenter/" behind the main proxy. Every address is the one page,
 * index.html, which sets its base to this before anything loads (the script in it).
 */
export const siteRoot = () => new URL("./", document.baseURI).pathname;

/** The router's basepath: the site's root without its last "/". */
export const basepath = () => siteRoot().replace(/\/+$/, "") || "/";

/**
 * The page as Presenter Companion serves it on the local network: there it is the remote alone,
 * at "/". The operator page marks the copy it gives the companion (useRemoteHost.ts uploadFiles).
 */
export const onCompanion = document.documentElement.dataset.page === "remote";

/** On the companion, the remote's addresses (/remote, /remote/…) are its root: "/" is /remote. */
export const companionRewrite: LocationRewrite = {
  input: ({ url }) => {
    url.pathname = url.pathname === "/" ? "/remote" : `/remote${url.pathname}`;
    return url;
  },
  output: ({ url }) => {
    url.pathname = url.pathname.replace(/^\/remote(?=\/|$)/, "") || "/";
    return url;
  },
};
