// The sync server's command line.
//
//   node main.ts                                serve on PORT (8090), data in DATA_DIR (./data)
//   node main.ts add-user <name> [password]     a new account (a password is made up when none is given)
//   node main.ts passwd <name> [password]
//   node main.ts remove-user <name>
//   node main.ts rename-user <name> <new name>
//   node main.ts users
//   node main.ts songs-account [name]           the account the public songs page shows
//   node main.ts clean-files [--dry-run]        delete the files no record names any more (also daily)
//
// Deployed, it is bundled as server.js (tools/release/deploy.sh): `node server.js add-user <name>`.
import { createServer } from "node:http";
import { resolve } from "node:path";
import {
  addUser,
  makePassword,
  removeUser,
  renameUser,
  setPassword,
  setSongsAccount,
  songsAccount,
} from "./accounts.ts";
import { createApi } from "./api/index.ts";
import { type Data, openData } from "./data.ts";
import { cleanFiles, describeClean, FILE_GRACE_MS } from "./files.ts";

const USAGE =
  "usage: node server.js [add-user <name> [password] | passwd <name> [password] | remove-user <name> | rename-user <name> <new name> | users | songs-account [name] | clean-files [--dry-run]]";

function serve(data: Data) {
  const port = Number(process.env.PORT ?? 8090);
  const api = createApi(data);
  createServer(api)
    .on("upgrade", api.upgrade)
    .listen(port, process.env.HOST ?? "0.0.0.0", () => console.log(`presenter server on :${port}`));
  // Once a day, and not at start: a deploy shouldn't delete anything by itself.
  setInterval(
    () => console.log(`cleaned files: ${describeClean(cleanFiles(data))}`),
    FILE_GRACE_MS,
  ).unref();
}

function run(data: Data, [command, name, given]: string[]) {
  if (!command) return serve(data);
  if (command === "add-user" && name) {
    const password = given ?? makePassword();
    addUser(data, name, password);
    console.log(given ? `added ${name}` : `added ${name}, password: ${password}`);
  } else if (command === "passwd" && name) {
    const password = given ?? makePassword();
    setPassword(data, name, password);
    console.log(given ? `changed ${name}'s password` : `${name}'s new password: ${password}`);
  } else if (command === "remove-user" && name) {
    console.log(
      removeUser(data, name)
        ? `removed ${name}, their library, and files no one else has`
        : `no user ${name}`,
    );
  } else if (command === "rename-user" && name && given) {
    renameUser(data, name, given);
    console.log(`renamed ${name} to ${given}`);
  } else if (command === "songs-account") {
    if (name) setSongsAccount(data, name);
    const account = songsAccount(data);
    console.log(
      account
        ? `the songs page shows ${account.name}'s songs`
        : "the songs page shows nothing: name an account",
    );
  } else if (command === "clean-files") {
    const dryRun = name === "--dry-run";
    const report = describeClean(cleanFiles(data, { dryRun }));
    console.log(`${dryRun ? "would clean" : "cleaned"}: ${report}`);
  } else if (command === "users") {
    const users = data.db.prepare("SELECT name, created FROM users ORDER BY name").all() as {
      name: string;
      created: number;
    }[];
    for (const u of users)
      console.log(`${u.name}\t${new Date(u.created).toISOString().slice(0, 10)}`);
  } else {
    console.log(USAGE);
    process.exitCode = 2;
  }
}

try {
  run(openData(resolve(process.env.DATA_DIR ?? "data")), process.argv.slice(2));
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
