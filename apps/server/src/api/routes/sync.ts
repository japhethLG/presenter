import { isStoreName } from "@presenter/protocol";
import { HttpError, readJson, sendJson } from "../../http.ts";
import type { Handler } from "../context.ts";

/** Changes per page of /api/changes. */
const PAGE = 500;

/** The account's changes after sequence number `since`, a page at a time. */
export const changes: Handler = (ctx, { res, url }, user) => {
  const since = Number(url.searchParams.get("since") ?? 0) || 0;
  const rows = ctx.q.changes.all(user.id, since, PAGE);
  sendJson(res, 200, {
    docs: rows.map((r) => ({
      store: r.store,
      id: r.id,
      updated: r.updated,
      seq: r.seq,
      data: r.data === null ? null : JSON.parse(r.data),
    })),
    seq: rows.at(-1)?.seq ?? since,
    more: rows.length === PAGE,
    // The account's name now: a device signed in before a rename learns it.
    name: user.name,
  });
};

interface IncomingDoc {
  store?: unknown;
  id?: unknown;
  data?: unknown;
  updated?: unknown;
}

/** Records changed on a device. The newer change wins; on a tie, the one that arrives last. */
export const putDocs: Handler = async (ctx, { req, res }, user) => {
  const { db } = ctx.data;
  const { docs } = await readJson<{ docs?: IncomingDoc[] }>(req);
  if (!Array.isArray(docs)) throw new HttpError(400, "docs: expected a list");
  let accepted = 0;
  db.exec("BEGIN");
  try {
    for (const d of docs) {
      if (
        !isStoreName(d?.store) ||
        typeof d.id !== "string" ||
        !d.id ||
        d.id.length > 512 ||
        !Number.isFinite(d.updated)
      ) {
        throw new HttpError(400, `not a record: ${JSON.stringify(d).slice(0, 100)}`);
      }
      const updated = d.updated as number;
      const current = ctx.q.doc.get(user.id, d.store, d.id);
      if (current && current.updated > updated) continue;
      ctx.q.put.run(
        user.id,
        d.store,
        d.id,
        d.data == null ? null : JSON.stringify(d.data),
        updated,
        ctx.q.next.get()!.n,
      );
      accepted++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  sendJson(res, 200, { accepted });
};

/** One record of the account, whole: the songs page edits a song without losing what it doesn't show. */
export const getDoc: Handler = (ctx, { res, match }, user) => {
  const [, store = "", id = ""] = match ?? [];
  const row = isStoreName(store)
    ? ctx.q.record.get(user.id, store, decodeURIComponent(id))
    : undefined;
  if (!row) throw new HttpError(404, "no such record");
  sendJson(res, 200, { data: JSON.parse(row.data), updated: row.updated });
};
