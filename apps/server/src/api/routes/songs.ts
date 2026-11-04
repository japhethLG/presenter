import { songsAccount } from "../../accounts.ts";
import { HttpError, sendJson } from "../../http.ts";
import type { PublicHandler } from "../context.ts";

interface SongRecord {
  title?: string;
  author?: string;
  copyright?: string;
  sections?: unknown[];
  links?: unknown[];
}
interface CollectionRecord {
  title?: string;
  songIds?: string[];
}

/**
 * The songs page's songs (public, no sign-in): every song of the church's account with only what
 * a singer needs (words, credits, links), and the collections to filter them by.
 */
export const publicSongs: PublicHandler = (ctx, { res }) => {
  const user = songsAccount(ctx.data);
  if (!user) throw new HttpError(404, "no songs page on this server");
  const rows = ctx.q.choirDocs
    .all(user.id)
    .map((r) => ({ store: r.store, id: r.id, data: JSON.parse(r.data) }));
  const songs = rows
    .filter((r) => r.store === "songs")
    .map(({ id, data }) => {
      const s = data as SongRecord;
      return {
        id,
        title: s.title ?? "",
        author: s.author ?? "",
        copyright: s.copyright ?? "",
        sections: s.sections ?? [],
        links: s.links ?? [],
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
  const known = new Set(songs.map((s) => s.id));
  const collections = rows
    .filter((r) => r.store === "collections")
    .map((r) => {
      const c = r.data as CollectionRecord;
      return {
        id: r.id,
        title: String(c.title ?? ""),
        songIds: (c.songIds ?? []).filter((id) => known.has(id)),
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
  sendJson(res, 200, { account: user.name, collections, songs });
};
