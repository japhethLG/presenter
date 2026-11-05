// Every address of the site, in one router: the one page, index.html, shows whichever the address
// says (docs/architecture.md, "Pages and their addresses").
//
//   /                  the operator             signed in (the web version: its library is on the server)
//   /plan              the planner              signed in
//   /sign-in           signing in               ?redirect=: where to go after
//   /songs             the songs page's list    no sign-in to read
//   /songs/$songId     a song
//   /songs/sign-in     signing in, on the songs page
//   /songs/new         adding a song            signed in, with an account allowed to
//   /songs/$songId/edit editing a song          the same
//   /remote            the remote               #session= (which computer) or on the companion
//   /remote/computers  choosing a computer      signed in
//   /output            the output window        opened by the operator
//   /stage             the stage display        opened by the operator
//
// Each page's code and stylesheet load with its route (lazyRouteComponent), so the shell itself is
// small: the remote, which Presenter Companion serves alone on the local network (at "/" there,
// paths.ts companionRewrite), is no bigger for the operator's routes. A document shows one page;
// going to another loads afresh (shared/routing/page.ts). What a remote is let in with stays after
// # (#session=, #device=, #pair=): a browser never sends that part to a server.
import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  lazyRouteComponent,
  Navigate,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { requireAccount, routePath, safeRedirect } from "./shared/routing/auth.ts";
import { ownDocument } from "./shared/routing/page.ts";
import { basepath, companionRewrite, onCompanion } from "./shared/routing/paths.ts";

const rootRoute = createRootRoute({
  component: () => (
    <>
      <HeadContent />
      <Outlet />
    </>
  ),
  // an address the site doesn't have: the operator (the remote, on the companion)
  notFoundComponent: () => <Navigate to={onCompanion ? "/remote" : "/"} replace />,
});

/** `?redirect=`, where sign-in goes after (checked as it's used: safeRedirect). */
const redirectSearch = (search: Record<string, unknown>): { redirect?: string } =>
  typeof search.redirect === "string" ? { redirect: search.redirect } : {};

// ---- the operator window: the operator, the planner (the same window without Live), sign-in

const OPERATOR = "Presenter";
const PLANNER = "Planner · Presenter";
const operator = () => import("./operator/pages.tsx");

const operatorLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "operator",
  beforeLoad: ownDocument("operator"),
  head: () => ({
    meta: [{ name: "theme-color", content: "#111214" }],
    links: [
      { rel: "manifest", href: "./manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "./icon-192.png" },
    ],
  }),
  component: lazyRouteComponent(operator, "OperatorLayout"),
});

const operatorRoute = createRoute({
  getParentRoute: () => operatorLayout,
  path: "/",
  beforeLoad: requireAccount("/sign-in"),
  head: () => ({ meta: [{ title: OPERATOR }] }),
  component: lazyRouteComponent(operator, "OperatorPage"),
});

const plannerRoute = createRoute({
  getParentRoute: () => operatorLayout,
  path: "plan",
  beforeLoad: requireAccount("/sign-in"),
  head: () => ({ meta: [{ title: PLANNER }] }),
  component: lazyRouteComponent(operator, "PlannerPage"),
});

const signInRoute = createRoute({
  getParentRoute: () => operatorLayout,
  path: "sign-in",
  validateSearch: redirectSearch,
  head: ({ match }) => ({
    meta: [
      {
        title: routePath(safeRedirect(match.search.redirect)).startsWith("/plan")
          ? PLANNER
          : OPERATOR,
      },
    ],
  }),
  component: lazyRouteComponent(operator, "SignInRoute"),
});

// ---- the songs page: the church's songs, to read on a phone; adding and editing, signed in

const songs = () => import("./songs/pages.tsx");

const songsLayout = createRoute({
  getParentRoute: () => rootRoute,
  path: "songs",
  beforeLoad: ownDocument("songs"),
  head: () => ({
    meta: [{ title: "Songs" }, { name: "theme-color", content: "#111214" }],
    links: [{ rel: "apple-touch-icon", href: "./icon-192.png" }],
  }),
  component: lazyRouteComponent(songs, "SongsLayout"),
});

const songListRoute = createRoute({
  getParentRoute: () => songsLayout,
  path: "/",
  component: lazyRouteComponent(songs, "SongListPage"),
});

const songRoute = createRoute({
  getParentRoute: () => songsLayout,
  path: "$songId",
  component: lazyRouteComponent(songs, "SongPage"),
});

const songsSignInRoute = createRoute({
  getParentRoute: () => songsLayout,
  path: "sign-in",
  validateSearch: redirectSearch,
  component: lazyRouteComponent(songs, "SongsSignInPage"),
});

const newSongRoute = createRoute({
  getParentRoute: () => songsLayout,
  path: "new",
  beforeLoad: requireAccount("/songs/sign-in"),
  component: lazyRouteComponent(songs, "NewSongPage"),
});

const editSongRoute = createRoute({
  getParentRoute: () => songsLayout,
  path: "$songId/edit",
  beforeLoad: requireAccount("/songs/sign-in"),
  component: lazyRouteComponent(songs, "EditSongPage"),
});

// ---- the remote (docs/remote.md): on the local network, from the companion; online, here

const remote = () => import("./remote/pages.tsx");

const remoteLayout = createRoute({
  getParentRoute: () => rootRoute,
  path: "remote",
  beforeLoad: ownDocument("remote"),
  head: () => ({
    meta: [
      { title: "Presenter remote" },
      { name: "theme-color", content: "#16171a" },
      { name: "color-scheme", content: "dark" },
    ],
  }),
  component: lazyRouteComponent(remote, "RemoteLayout"),
});

const remoteRoute = createRoute({
  getParentRoute: () => remoteLayout,
  path: "/",
  /** `view=speaker`: the speaker's view (the slide, the notes, the clock). */
  validateSearch: (search: Record<string, unknown>): { view?: "speaker" } =>
    search.view === "speaker" ? { view: "speaker" } : {},
  beforeLoad: ({ location }) => {
    if (onCompanion || new URLSearchParams(location.hash).get("session")) return;
    // the website's remote, not told which computer: one of the account's, signed in
    requireAccount("/sign-in")({ location });
    throw redirect({ to: "/remote/computers", replace: true });
  },
  component: lazyRouteComponent(remote, "RemotePage"),
});

const computersRoute = createRoute({
  getParentRoute: () => remoteLayout,
  path: "computers",
  /** `choose`: asked to switch, so it asks even when there's one computer, or one chosen before. */
  validateSearch: (search: Record<string, unknown>): { choose?: true } =>
    search.choose === true || search.choose === "true" ? { choose: true } : {},
  beforeLoad: ({ location }) => {
    // the companion's remote is that computer's
    if (onCompanion) throw redirect({ to: "/remote", replace: true });
    requireAccount("/sign-in")({ location });
  },
  loaderDeps: ({ search }) => ({ choose: search.choose === true }),
  loader: async ({ deps }) => {
    const { account } = await import("./shared/data/account.ts");
    const { found, listComputers, pick } = await import("./remote/Computers.tsx");
    const computers = await listComputers(account()?.token ?? "");
    if (!computers) return { computers: null };
    found.computers = computers;
    const sure = pick(computers, deps.choose);
    if (sure) throw redirect({ to: "/remote", hash: `session=${sure.session}`, replace: true });
    return { computers };
  },
  component: lazyRouteComponent(remote, "ComputersPage"),
});

// ---- the output and stage windows the operator opens

const outputRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "output",
  beforeLoad: ownDocument("output"),
  head: () => ({ meta: [{ title: "Output" }] }),
  component: lazyRouteComponent(() => import("./output/Output.tsx"), "Output"),
});

const stageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "stage",
  beforeLoad: ownDocument("stage"),
  head: () => ({ meta: [{ title: "Stage display" }] }),
  component: lazyRouteComponent(() => import("./stage/Stage.tsx"), "Stage"),
});

const routeTree = rootRoute.addChildren([
  operatorLayout.addChildren([operatorRoute, plannerRoute, signInRoute]),
  songsLayout.addChildren([
    songListRoute,
    songRoute,
    songsSignInRoute,
    newSongRoute,
    editSongRoute,
  ]),
  remoteLayout.addChildren([remoteRoute, computersRoute]),
  outputRoute,
  stageRoute,
]);

export const router = createRouter({
  routeTree,
  // on the website under its folder (/presenter/…); on the companion, the remote at "/"
  ...(onCompanion ? { rewrite: companionRewrite } : { basepath: basepath() }),
  // the songs list back where it was; a song opens at its top
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
