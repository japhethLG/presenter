// Web e2e scenarios: the checks at the end: no file kept that the library doesn't name, no page
// errors.
import { expectEqual } from "../lib.mjs";
import { errors, page } from "./setup.mjs";

export const scenarios = [
  [
    "every file kept on this computer is one the library names: deletes and edits leave none behind",
    async () => {
      const unnamed = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const all = (store) =>
          new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).getAll().onsuccess = (e) =>
                r(e.target.result)),
          );
        const named = new Set(
          [...(await all("media")), ...(await all("bibles"))].map((r) => r.hash),
        );
        return (await all("files"))
          .filter((f) => !named.has(f.hash))
          .map((f) => `${f.hash.slice(0, 8)} (${f.blob.type}, ${f.blob.size} bytes)`);
      });
      expectEqual(unnamed, [], "files kept here that nothing names");
    },
  ],

  [
    "no page errors in either window",
    async () => {
      expectEqual(errors, [], "page errors");
    },
  ],
];
