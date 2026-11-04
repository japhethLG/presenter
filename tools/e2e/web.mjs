// End-to-end tests of the web app in headless, muted Chrome.
//
//   npm run build && node tools/e2e/web.mjs      against the production build (vite preview)
//   E2E_DEV=1 node tools/e2e/web.mjs             against the dev server
//   E2E_URL=https://…/presenter/ node tools/e2e/web.mjs   against a deployed copy
//
// Needs reference/extract (tools/re/extract.sh) and Google Chrome.
//
// The scenarios are in web/, a file per area (web/<group>.mjs), run in the order of `groups`
// below. web/setup.mjs starts the app, the sync API and Chrome, and holds the helpers and the
// state the scenarios share. They run as one story: each scenario uses what the ones before it
// left (the library, the operator's page and output window, the default theme), so a group runs
// with every group before it:
//
//   node tools/e2e/web.mjs --to <group>        the groups up to and including that one
//   node tools/e2e/web.mjs --only <group>…     just these, for the groups that use nothing the
//                                              others leave (each opens its own computers):
//                                              library, accounts, account-rename
//   E2E_LIST=1 node tools/e2e/web.mjs [--to …]  the titles that would run, in order; starts
//                                              nothing (lib.mjs still checks reference/extract)
//
// A run that stops before `closing` leaves out its checks (no stray files, no page errors).
import { run } from "./lib.mjs";
import { scenarios as accountRename } from "./web/account-rename.mjs";
import { scenarios as accounts } from "./web/accounts.mjs";
import { scenarios as alerts } from "./web/alerts.mjs";
import { scenarios as closing } from "./web/closing.mjs";
import { scenarios as demoPresentation } from "./web/demo-presentation.mjs";
import { scenarios as documents } from "./web/documents.mjs";
import { scenarios as history } from "./web/history.mjs";
import { scenarios as library } from "./web/library.mjs";
import { scenarios as listening } from "./web/listening.mjs";
import { scenarios as live } from "./web/live.mjs";
import { scenarios as media } from "./web/media.mjs";
import { scenarios as planner } from "./web/planner.mjs";
import { scenarios as presentations } from "./web/presentations.mjs";
import { scenarios as remote } from "./web/remote.mjs";
import { scenarios as resilience } from "./web/resilience.mjs";
import { scenarios as schedule } from "./web/schedule.mjs";
import { scenarios as schedules } from "./web/schedules.mjs";
import { scenarios as scripture } from "./web/scripture.mjs";
import { scenarios as sermon } from "./web/sermon.mjs";
import { scenarios as settings } from "./web/settings.mjs";
import { start, stop } from "./web/setup.mjs";
import { scenarios as songs } from "./web/songs.mjs";
import { scenarios as songsPage } from "./web/songs-page.mjs";
import { scenarios as themes } from "./web/themes.mjs";
import { scenarios as videoLinks } from "./web/video-links.mjs";

/** The groups, in the order they run. */
const groups = {
  library,
  schedule,
  live,
  presentations,
  songs,
  schedules,
  themes,
  "demo-presentation": demoPresentation,
  alerts,
  scripture,
  listening,
  media,
  accounts,
  resilience,
  history,
  documents,
  "songs-page": songsPage,
  planner,
  remote,
  "video-links": videoLinks,
  sermon,
  settings,
  "account-rename": accountRename,
  closing,
};
/** The groups that use nothing the groups before them leave: each opens its own computers. */
const standalone = ["library", "accounts", "account-rename"];

const names = Object.keys(groups);
function usage(problem) {
  console.error(`${problem}\nusage: node tools/e2e/web.mjs [--to <group> | --only <group>…]`);
  console.error(`groups, in order: ${names.join(", ")}`);
  process.exit(2);
}
const [flag, ...named] = process.argv.slice(2);
for (const name of named) if (!(name in groups)) usage(`no group "${name}"`);
let chosen = names;
if (flag === "--to") {
  if (named.length !== 1) usage("--to takes one group");
  chosen = names.slice(0, names.indexOf(named[0]) + 1);
} else if (flag === "--only") {
  if (!named.length) usage("--only takes groups");
  const dependent = named.find((name) => !standalone.includes(name));
  if (dependent)
    usage(`${dependent} builds on the groups before it: run them too, with --to ${dependent}`);
  chosen = names.filter((name) => named.includes(name));
} else if (flag in groups) usage(`a group builds on those before it: --to ${flag}`);
else if (flag !== undefined) usage(`unknown option ${flag}`);
const scenarios = chosen.flatMap((name) => groups[name]);

if (process.env.E2E_LIST) {
  for (const [title] of scenarios) console.log(title);
  process.exit(0);
}

await start();
const ok = await run("web e2e", scenarios);
await stop();
process.exit(ok ? 0 : 1);
