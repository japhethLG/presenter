import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addUser,
  cleanFiles,
  createApi,
  FILE_GRACE_MS,
  openData,
  removeUser,
  renameUser,
  SLIDES_SCHEMA,
  TEMPLATE_SCHEMA,
  setPassword,
  setSongsAccount,
  socketAi,
  songsAccount,
  type Ai,
  type AiJob,
  type Data,
} from "../src/index.ts";

let dir: string;
let data: Data;
let server: Server;
let base: string;

const portOf = (s: Server) => (s.address() as AddressInfo).port;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "presenter-server-"));
  data = openData(dir);
  addUser(data, "alice", "alice-password");
  addUser(data, "bob", "bob-password");
  server = createServer(createApi(data));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${portOf(server)}/presenter/api`;
});
afterAll(() => {
  server.close();
  data.db.close();
  rmSync(dir, { recursive: true, force: true });
});

interface CallOptions {
  token?: string;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

/** A JSON answer, read loosely: the tests check its fields. */
// biome-ignore lint/suspicious/noExplicitAny: test assertions read arbitrary fields
type Json = any;

/** A response whose json() is read loosely by the tests. */
type JsonResponse = Omit<Response, "json"> & { json(): Promise<Json> };

/** An API request; its response's json() is read loosely by the tests. */
const call = (path: string, { token, method = "GET", body, headers = {} }: CallOptions = {}) =>
  fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body),
  }) as Promise<JsonResponse>;
const login = async (name: string, password: string): Promise<string> =>
  (await (await call("/login", { method: "POST", body: { name, password } })).json()).token;
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

describe("server", () => {
  it("signs in with the right password only", async () => {
    expect(
      (
        await call("/login", {
          method: "POST",
          body: { name: "alice", password: "wrong-password" },
        })
      ).status,
    ).toBe(403);
    expect((await call("/me")).status).toBe(401);
    const token = await login("alice", "alice-password");
    expect(await (await call("/me", { token })).json()).toMatchObject({
      name: "alice",
      devices: 1,
    });
    expect((await call("/logout", { token, method: "POST" })).status).toBe(200);
    expect((await call("/me", { token })).status).toBe(401);
  });

  it("keeps each account's records apart, and the newer change wins", async () => {
    const alice = await login("alice", "alice-password");
    const bob = await login("bob", "bob-password");
    const song = { id: "s1", title: "Amazing Grace" };
    await call("/docs", {
      token: alice,
      method: "POST",
      body: { docs: [{ store: "songs", id: "s1", updated: 100, data: song }] },
    });
    const first = await (await call("/changes?since=0", { token: alice })).json();
    expect(first.docs.map((d: Json) => d.data)).toEqual([song]);
    expect((await (await call("/changes?since=0", { token: bob })).json()).docs).toEqual([]);

    // an older change (a device that was offline) does not overwrite a newer one
    await call("/docs", {
      token: alice,
      method: "POST",
      body: { docs: [{ store: "songs", id: "s1", updated: 50, data: { ...song, title: "old" } }] },
    });
    expect(
      (await (await call(`/changes?since=${first.seq}`, { token: alice })).json()).docs,
    ).toEqual([]);
    // a newer one does, and a delete is a record with no data
    await call("/docs", {
      token: alice,
      method: "POST",
      body: { docs: [{ store: "songs", id: "s1", updated: 200, data: null }] },
    });
    const after = await (await call(`/changes?since=${first.seq}`, { token: alice })).json();
    expect(after.docs).toMatchObject([{ store: "songs", id: "s1", data: null, updated: 200 }]);

    expect(
      (
        await call("/docs", {
          token: alice,
          method: "POST",
          body: { docs: [{ store: "nope", id: "x", updated: 1 }] },
        })
      ).status,
    ).toBe(400);
  });

  it("stores files by their hash, readable by the account that uploaded them", async () => {
    const alice = await login("alice", "alice-password");
    const bob = await login("bob", "bob-password");
    const bytes = new TextEncoder().encode("a picture");
    const hash = sha(bytes);
    const missing = async (token: string) =>
      (
        await (
          await call("/files/missing", {
            token,
            method: "POST",
            body: { hashes: [hash, "nonsense"] },
          })
        ).json()
      ).missing;
    expect(await missing(alice)).toEqual([hash]);
    expect(
      (
        await call(`/files/${sha(new Uint8Array([1]))}`, {
          token: alice,
          method: "PUT",
          body: bytes,
        })
      ).status,
    ).toBe(400);
    expect(
      (await call(`/files/${hash}`, { token: alice, method: "PUT", body: bytes })).status,
    ).toBe(200);
    expect(
      new Uint8Array(await (await call(`/files/${hash}`, { token: alice })).arrayBuffer()),
    ).toEqual(bytes);
    expect(await missing(alice)).toEqual([]);
    expect(await missing(bob)).toEqual([hash]);
    // bob has not uploaded it, so it isn't his to read
    expect((await call(`/files/${hash}`, { token: bob })).status).toBe(404);
  });

  it("signs out everywhere when the password changes", async () => {
    const token = await login("bob", "bob-password");
    setPassword(data, "bob", "new-bob-password");
    expect((await call("/me", { token })).status).toBe(401);
    expect(await login("bob", "new-bob-password")).toBeTruthy();
  });

  it("changes the password from the app: this device stays signed in, the others are signed out", async () => {
    addUser(data, "frank", "frank-password");
    const here = await login("frank", "frank-password");
    const there = await login("frank", "frank-password");
    const elsewhere = await login("frank", "frank-password");
    const me = await (await call("/me", { token: here })).json();
    expect(me).toMatchObject({ name: "frank", devices: 3 });
    expect(me.created).toBeGreaterThan(0);
    const change = (body: { current: string; password: string }, ip = "203.0.113.20") =>
      call("/password", { token: here, method: "POST", body, headers: { "X-Forwarded-For": ip } });

    expect((await change({ current: "frank-password", password: "short" })).status).toBe(400);
    const wrong = await change({ current: "not-it", password: "frank-new-password" });
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).error).toBe("the current password is wrong");
    expect(
      (await change({ current: "frank-password", password: "frank-new-password" })).status,
    ).toBe(200);
    expect((await call("/me", { token: here })).status).toBe(200);
    expect((await call("/me", { token: there })).status).toBe(401);
    expect((await call("/me", { token: elsewhere })).status).toBe(401);
    expect(await login("frank", "frank-new-password")).toBeTruthy();

    // signing out the other devices keeps this one
    const other = await login("frank", "frank-new-password");
    expect((await call("/logout-others", { token: here, method: "POST" })).status).toBe(200);
    expect((await call("/me", { token: other })).status).toBe(401);
    expect(await (await call("/me", { token: here })).json()).toMatchObject({ devices: 1 });

    // wrong current passwords count toward the lockout, as wrong sign-ins do
    for (let i = 0; i < 10; i++)
      expect(
        (await change({ current: "guess", password: "frank-third-password" }, "203.0.113.21"))
          .status,
      ).toBe(403);
    expect(
      (
        await change(
          { current: "frank-new-password", password: "frank-third-password" },
          "203.0.113.21",
        )
      ).status,
    ).toBe(429);
  });

  it("the songs page: every song of the church's account, with only their words, credits and links, without signing in", async () => {
    addUser(data, "grace", "grace-password");
    const token = await login("grace", "grace-password");
    const song = (id: string, title: string, extra: object = {}) => ({
      id,
      title,
      author: "A",
      copyright: "PD",
      administrator: "secret admin",
      ccli: "1",
      tags: "x",
      sections: [{ label: "Verse 1", lines: [title] }],
      ...extra,
    });
    const docs = [
      [
        "songs",
        "s1",
        song("s1", "Shared", { links: [{ label: "Recording", url: "https://example.org/r" }] }),
      ],
      ["songs", "s2", song("s2", "Also shared")],
      ["collections", "choir", { id: "choir", title: "Choir", songIds: ["s1", "s2", "gone"] }],
      ["collections", "empty", { id: "empty", title: "Empty", songIds: ["gone"] }],
      ["schedules", "x", { id: "x", title: "Sunday", items: [] }],
    ].map(([store, id, d]) => ({ store, id, updated: 1, data: d }));
    await call("/docs", { token, method: "POST", body: { docs } });
    // several accounts and none named: no page
    expect((await call("/public/songs")).status).toBe(404);
    setSongsAccount(data, "grace");
    const res = await call("/public/songs");
    expect(res.status).toBe(200);
    const page = await res.json();
    expect(page.account).toBe("grace");
    // an empty collection too: a song can be put in it
    expect(page.collections).toEqual([
      { id: "choir", title: "Choir", songIds: ["s1", "s2"] },
      { id: "empty", title: "Empty", songIds: [] },
    ]);
    expect(page.songs.map((s: Json) => s.title)).toEqual(["Also shared", "Shared"]);
    expect(page.songs[1]).toEqual({
      id: "s1",
      title: "Shared",
      author: "A",
      copyright: "PD",
      sections: [{ label: "Verse 1", lines: ["Shared"] }],
      links: [{ label: "Recording", url: "https://example.org/r" }],
    });
    expect(JSON.stringify(page)).not.toContain("secret admin");
    expect(JSON.stringify(page)).not.toContain("Sunday");
    // one record, whole, for the account only
    expect(await (await call("/docs/songs/s1", { token })).json()).toEqual({
      data: song("s1", "Shared", { links: [{ label: "Recording", url: "https://example.org/r" }] }),
      updated: 1,
    });
    expect(
      (await call("/docs/songs/s1", { token: await login("alice", "alice-password") })).status,
    ).toBe(404);
    expect((await call("/docs/songs/s1")).status).toBe(401);
    expect((await call("/docs/nope/s1", { token })).status).toBe(404);
    // the account knows it is the one shown
    expect(await (await call("/me", { token })).json()).toMatchObject({ songsPage: true });
    expect(
      await (await call("/me", { token: await login("alice", "alice-password") })).json(),
    ).toMatchObject({ songsPage: false });
    expect(() => setSongsAccount(data, "nobody")).toThrow("no user nobody");
    setSongsAccount(data, null);
    expect(songsAccount(data)).toBeUndefined();
  });

  it("the songs page: the only account, when none is named", () => {
    const dir2 = mkdtempSync(join(tmpdir(), "presenter-one-"));
    const one = openData(dir2);
    try {
      expect(songsAccount(one)).toBeUndefined();
      addUser(one, "church", "church-password");
      expect(songsAccount(one)?.name).toBe("church");
      addUser(one, "helper", "helper-password");
      expect(songsAccount(one)).toBeUndefined();
    } finally {
      one.db.close();
      rmSync(dir2, { recursive: true, force: true });
    }
  });

  it("fetches a link for an account: never a private address, also behind a redirect or a name", async () => {
    const token = await login("alice", "alice-password");
    const fetchLink = (url: string, t = token) =>
      call("/fetch", { token: t, method: "POST", body: { url } });
    // a site on this machine: private, so refused however it is named
    const site = createServer((req, res) =>
      req.url === "/away"
        ? res.writeHead(302, { Location: `http://127.0.0.1:${portOf(site)}/pic.png` }).end()
        : res.writeHead(200, { "Content-Type": "image/png" }).end("PNG bytes"),
    );
    await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
    const port = portOf(site);
    try {
      for (const url of [
        `http://127.0.0.1:${port}/pic.png`,
        `http://localhost:${port}/pic.png`,
        `http://[::1]:${port}/pic.png`,
        "http://10.0.0.1/x",
        "http://169.254.169.254/latest/meta-data/",
      ]) {
        const res = await fetchLink(url);
        expect(res.status, url).toBe(400);
        expect((await res.json()).error).toBe("a private address");
      }
      expect((await fetchLink("file:///etc/passwd")).status).toBe(400);
      expect((await fetchLink("ftp://example.org/x")).status).toBe(400);
      expect(
        (await call("/fetch", { method: "POST", body: { url: "https://example.org" } })).status,
      ).toBe(401);

      // where private addresses are allowed (the tests' own pictures), it passes the file on, after a redirect too
      const open = createServer(createApi(data, { allowPrivateFetch: true }));
      await new Promise<void>((r) => open.listen(0, "127.0.0.1", r));
      try {
        const res = await fetch(`http://127.0.0.1:${portOf(open)}/api/fetch`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ url: `http://localhost:${port}/away` }),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toBe("image/png");
        expect(await res.text()).toBe("PNG bytes");
      } finally {
        open.close();
      }
    } finally {
      site.close();
    }
  });

  it("slides from a document: Claude sees numbered blocks and answers with numbers; the outline is checked for what is on no slide", async () => {
    const asked: AiJob[] = [];
    let answer: Json;
    const ai: Ai = async (job) => {
      asked.push(job);
      return answer;
    };
    const api = createServer(createApi(data, { ai }));
    await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
    const token = await login("alice", "alice-password");
    const slides = (body: Json) =>
      fetch(`http://127.0.0.1:${portOf(api)}/api/ai/slides`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }) as Promise<JsonResponse>;
    const blocks = [
      { id: 1, text: "Saved by Grace", kind: "heading" },
      { id: 2, text: "Transition: read Ephesians 2.", kind: "text" },
      { id: 3, text: "I. We are saved through faith.", kind: "bold" },
      { id: 4, text: "(1) Sama sa giingon sa Roma 8:28.", kind: "bold" },
      { id: 5, text: "(2) Not by works.", kind: "bold" },
      { id: 6, text: "[Pause here.]", kind: "text" },
    ];
    const library = [
      {
        id: "s1",
        title: "Amazing Grace",
        tags: "Hymn",
        first: "Amazing grace how sweet the sound",
      },
    ];
    try {
      answer = {
        title: "Grace",
        kind: "sermon",
        structure: "document",
        note: "Title, one point with two items.",
        slides: [
          { kind: "section", heading: 3, section: null, from: 3, to: 3 },
          { kind: "title", heading: 1, section: null, from: 1, to: 1 },
          { kind: "point", heading: 9, section: null, from: 4, to: 4 },
          { kind: "point", heading: 3, section: 3, from: 4, to: 4 },
          { kind: "text", heading: null, section: 77, from: 4, to: 4 },
          { kind: "text", heading: null, section: null, from: 6, to: 5 },
          { kind: "text", heading: null, section: null, from: 5, to: 40 },
        ],
        left: [
          { from: 2, to: 2, why: "cue" },
          { from: 9, to: 9, why: "note" },
        ],
        passages: [
          { ref: "Romans 8:28", at: 4, how: "cited" },
          { ref: "John 3:16", at: 99, how: "quoted" },
        ],
        songs: [
          { id: "s1", when: "opening", reason: "About grace" },
          { id: "made-up", when: "closing", reason: "x" },
        ],
      };
      const res = await slides({ blocks, songs: library });
      expect(res.status).toBe(200);
      const plan: Json = await res.json();
      expect(plan).toEqual({
        title: "Grace",
        kind: "sermon",
        structure: "document",
        note: "Title, one point with two items.",
        // in the document's order; a heading the document hasn't is none; a block already on a slide isn't on another
        slides: [
          { kind: "title", heading: 1, section: null, from: 1, to: 1 },
          { kind: "section", heading: 3, section: null, from: 3, to: 3 },
          { kind: "point", heading: null, section: null, from: 4, to: 4 },
        ],
        left: [{ from: 2, to: 2, why: "cue" }],
        // on no slide, and not left out: for the operator to see
        unplaced: [5, 6],
        passages: [{ ref: "Romans 8:28", at: 4, how: "cited" }],
        songs: [{ id: "s1", when: "opening", reason: "About grace" }],
      });
      expect(asked[0]!.schema).toEqual(SLIDES_SCHEMA);
      expect(asked[0]!.prompt).toContain(
        "<document>\n[1] (heading) Saved by Grace\n[2] Transition: read Ephesians 2.\n[3] (bold) I. We are saved through faith.\n[4] (bold) (1) Sama sa giingon sa Roma 8:28.",
      );
      expect(asked[0]!.prompt).toContain(
        "s1 | Amazing Grace | Hymn | Amazing grace how sweet the sound",
      );
      expect(asked[0]!.prompt).not.toContain("<feedback>");

      // feedback on it: the previous answer goes back checked again (a block the document hasn't, gone), with the feedback
      const tampered = {
        ...plan,
        slides: [...plan.slides, { kind: "text", heading: null, section: null, from: 50, to: 60 }],
      };
      answer = { ...answer, note: "Revised." };
      expect(
        (
          await slides({
            blocks,
            songs: library,
            previous: tampered,
            feedback: "Put the pause on a slide.",
          })
        ).status,
      ).toBe(200);
      const revision = asked.at(-1)!.prompt;
      expect(revision).toContain("<feedback>\nPut the pause on a slide.\n</feedback>");
      const previous = JSON.parse(
        /<previous_answer>\n(.*)\n<\/previous_answer>/.exec(revision)![1]!,
      );
      expect(previous.slides).toEqual(plan.slides);
      expect(previous.unplaced).toBeUndefined();
      expect((await slides({ blocks, previous: plan })).status).toBe(400);

      // not a sermon: no songs
      answer = { ...answer, kind: "other" };
      expect((await (await slides({ blocks, songs: library })).json()).songs).toEqual([]);
      expect((await slides({ blocks: [] })).status).toBe(400);
      expect((await slides({ blocks: [{ id: 2, text: "out of order" }] })).status).toBe(400);
      expect((await slides({ blocks: [{ id: 1, text: "x".repeat(60_001) }] })).status).toBe(413);
      // sixty a day (this test has used three: refused requests don't count)
      for (let i = 3; i < 60; i++) expect((await slides({ blocks })).status).toBe(200);
      const over = await slides({ blocks });
      expect(over.status).toBe(429);
      expect((await over.json()).error).toContain("try again tomorrow");
    } finally {
      api.close();
    }
    // without AI on the server, and with its helper not running
    expect(
      (
        await call("/ai/slides", {
          token: await login("bob", "new-bob-password"),
          method: "POST",
          body: { blocks },
        })
      ).status,
    ).toBe(503);
    await expect(
      socketAi(join(dir, "no-helper.sock"))({ system: "", prompt: "", schema: {} }),
    ).rejects.toThrow("AI isn't set up on this server");
    // the old request, which let Claude write the slides, is gone
    expect(
      (
        await call("/ai/plan", {
          token: await login("bob", "new-bob-password"),
          method: "POST",
          body: { sermon: "x" },
        })
      ).status,
    ).toBe(404);
  });

  it("a template's look from a description: only a design family, colours and the app's fonts", async () => {
    let answer: Json;
    const asked: AiJob[] = [];
    const ai: Ai = async (job) => {
      asked.push(job);
      return answer;
    };
    const api = createServer(createApi(data, { ai }));
    await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
    const token = await login("alice", "alice-password");
    const make = (body: Json) =>
      fetch(`http://127.0.0.1:${portOf(api)}/api/ai/template`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }) as Promise<JsonResponse>;
    try {
      answer = {
        title: "Advent",
        design: "baroque",
        background: "#1B2A4A",
        accent: "gold",
        heading: { font: "Source Serif 4", color: "#F4D6A0" },
        body: { font: "Comic Sans", color: "red" },
        muted: "#8899AA",
      };
      const res = await make({ description: "dark blue, calm, for Advent" });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        title: "Advent",
        design: "modern",
        background: "#1b2a4a",
        accent: "#d9a441",
        heading: { font: "Source Serif 4", color: "#f4d6a0" },
        body: { font: "Inter", color: "#e5e7eb" },
        muted: "#8899aa",
      });
      expect(asked[0]!.schema).toEqual(TEMPLATE_SCHEMA);
      expect(asked[0]!.prompt).toBe("<description>\ndark blue, calm, for Advent\n</description>");
      expect((await make({ description: " " })).status).toBe(400);
      expect((await make({ description: "x".repeat(1001) })).status).toBe(413);
    } finally {
      api.close();
    }
  });

  it("removing an account removes its records, and the files no one else has", async () => {
    addUser(data, "carol", "carol-password");
    addUser(data, "dave", "dave-password");
    const carol = await login("carol", "carol-password");
    const dave = await login("dave", "dave-password");
    const only = new TextEncoder().encode("carol's only");
    const shared = new TextEncoder().encode("both have this");
    for (const [token, bytes] of [
      [carol, only],
      [carol, shared],
      [dave, shared],
    ] as [string, Uint8Array][])
      await call(`/files/${sha(bytes)}`, { token, method: "PUT", body: bytes });
    await call("/docs", {
      token: carol,
      method: "POST",
      body: { docs: [{ store: "songs", id: "c1", updated: 1, data: { id: "c1" } }] },
    });
    expect(removeUser(data, "carol")).toBe(true);
    expect(existsSync(join(dir, "files", sha(only)))).toBe(false);
    expect(existsSync(join(dir, "files", sha(shared)))).toBe(true);
    expect(
      (data.db.prepare("SELECT count(*) AS n FROM docs WHERE id = 'c1'").get() as { n: number }).n,
    ).toBe(0);
    expect((await call("/me", { token: carol })).status).toBe(401);
    expect(removeUser(data, "carol")).toBe(false);
    // a file left with no owner (an upload that outlived its account) goes with the next removal
    const { writeFileSync } = await import("node:fs");
    const stray = sha(new TextEncoder().encode("stray"));
    writeFileSync(join(dir, "files", stray), "stray");
    addUser(data, "erin", "erin-password");
    removeUser(data, "erin");
    expect(existsSync(join(dir, "files", stray))).toBe(false);
    expect(existsSync(join(dir, "files", sha(shared)))).toBe(true);
  });

  it("renames an account: its sign-ins, library and songs page stay, and a device learns the new name", async () => {
    addUser(data, "ivy", "ivy-password");
    const ivy = await login("ivy", "ivy-password");
    await call("/docs", {
      token: ivy,
      method: "POST",
      body: {
        docs: [{ store: "songs", id: "i1", updated: 1, data: { id: "i1", title: "Ivy's" } }],
      },
    });
    const before = songsAccount(data);
    setSongsAccount(data, "ivy");
    expect(() => renameUser(data, "ivy", "alice")).toThrow(/taken/);
    expect(() => renameUser(data, "ivy", "not a name")).toThrow(/user name/);
    expect(() => renameUser(data, "nobody", "x")).toThrow(/no user/);
    renameUser(data, "ivy", "admin-ivy");
    const page = await (await call("/changes?since=0", { token: ivy })).json();
    expect(page.name).toBe("admin-ivy");
    expect(page.docs.map((d: Json) => d.id)).toEqual(["i1"]);
    expect(songsAccount(data)!.name).toBe("admin-ivy");
    expect(
      (await call("/login", { method: "POST", body: { name: "ivy", password: "ivy-password" } }))
        .status,
    ).toBe(403);
    expect(await login("admin-ivy", "ivy-password")).toBeTruthy();
    setSongsAccount(data, before?.name ?? null);
  });

  it("locks an address out after ten wrong passwords", async () => {
    const wrong = () =>
      call("/login", {
        method: "POST",
        body: { name: "alice", password: "nope" },
        headers: { "X-Forwarded-For": "203.0.113.9" },
      });
    for (let i = 0; i < 10; i++) expect((await wrong()).status).toBe(403);
    expect((await wrong()).status).toBe(429);
  });
});

describe("cleaning up files no record names", () => {
  const DAY = FILE_GRACE_MS;
  let cdir: string;
  let cdata: Data;
  let cserver: Server;
  let cbase: string;
  let clock: number;
  const at = (path: string, opts: CallOptions = {}) =>
    fetch(`${cbase}${path}`, {
      method: opts.method ?? "GET",
      headers: { ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
      body:
        opts.body === undefined || opts.body instanceof Uint8Array
          ? opts.body
          : JSON.stringify(opts.body),
    }) as Promise<JsonResponse>;
  const signIn = async (name: string): Promise<string> =>
    (
      await (
        await at("/login", { method: "POST", body: { name, password: `${name}-password` } })
      ).json()
    ).token;
  const upload = (token: string, bytes: Uint8Array) =>
    at(`/files/${sha(bytes)}`, { token, method: "PUT", body: bytes });
  const record = (token: string, id: string, data: object | null) =>
    at("/docs", {
      token,
      method: "POST",
      body: { docs: [{ store: "media", id, updated: clock, data }] },
    });
  const onDisk = (bytes: Uint8Array) => existsSync(join(cdir, "files", sha(bytes)));
  const bytes = (s: string) => new TextEncoder().encode(s);

  beforeAll(async () => {
    cdir = mkdtempSync(join(tmpdir(), "presenter-clean-"));
    cdata = openData(cdir);
    clock = 1_000_000_000_000;
    addUser(cdata, "fay", "fay-password");
    addUser(cdata, "gus", "gus-password");
    cserver = createServer(createApi(cdata, { now: () => clock }));
    await new Promise<void>((r) => cserver.listen(0, "127.0.0.1", r));
    cbase = `http://127.0.0.1:${portOf(cserver)}/presenter/api`;
  });
  afterAll(() => {
    cserver.close();
    cdata.db.close();
    rmSync(cdir, { recursive: true, force: true });
  });

  it("keeps what a record names and what was used within a day; takes the rest; reports first when asked", async () => {
    const fay = await signIn("fay");
    const named = bytes("named"),
      unnamed = bytes("unnamed"),
      recent = bytes("recent"),
      deleted = bytes("deleted");
    for (const b of [named, unnamed, deleted]) await upload(fay, b);
    await record(fay, "Images/a.png", { path: "Images/a.png", hash: sha(named) });
    await record(fay, "Images/b.png", { path: "Images/b.png", hash: sha(deleted) });
    await record(fay, "Images/b.png", null); // deleted since
    clock += 2 * DAY;
    await upload(fay, recent);
    const dry = cleanFiles(cdata, { now: clock, dryRun: true });
    expect(dry.byAccount.fay!.files).toBe(2);
    expect([onDisk(unnamed), onDisk(deleted)]).toEqual([true, true]);
    const done = cleanFiles(cdata, { now: clock });
    expect(done).toEqual(dry);
    expect([onDisk(named), onDisk(recent), onDisk(unnamed), onDisk(deleted)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    // and the account can no longer fetch what went
    expect((await at(`/files/${sha(unnamed)}`, { token: fay })).status).toBe(404);
  });

  it("asking whether the server has a file counts as using it: the record on its way finds it", async () => {
    const fay = await signIn("fay");
    const again = bytes("added again");
    await upload(fay, again);
    clock += 2 * DAY;
    // the same picture added again: the server has it, so it isn't sent; then the record comes
    expect(
      await (
        await at("/files/missing", { token: fay, method: "POST", body: { hashes: [sha(again)] } })
      ).json(),
    ).toEqual({ missing: [] });
    cleanFiles(cdata, { now: clock });
    expect(onDisk(again)).toBe(true);
    await record(fay, "Images/again.png", { path: "Images/again.png", hash: sha(again) });
    clock += 2 * DAY;
    cleanFiles(cdata, { now: clock });
    expect((await at(`/files/${sha(again)}`, { token: fay })).status).toBe(200);
  });

  it("a file two accounts have goes from the one that no longer names it, and stays on disk for the other", async () => {
    const fay = await signIn("fay");
    const gus = await signIn("gus");
    const shared = bytes("shared");
    await upload(fay, shared);
    await upload(gus, shared);
    await record(gus, "Images/s.png", { path: "Images/s.png", hash: sha(shared) });
    clock += 2 * DAY;
    const done = cleanFiles(cdata, { now: clock });
    expect(done.byAccount.fay?.files).toBe(1);
    expect(onDisk(shared)).toBe(true);
    expect((await at(`/files/${sha(shared)}`, { token: fay })).status).toBe(404);
    expect((await at(`/files/${sha(shared)}`, { token: gus })).status).toBe(200);
  });

  it("older data gets the column, and its files count as long unused", () => {
    const old = mkdtempSync(join(tmpdir(), "presenter-old-"));
    const first = openData(old);
    first.db.exec(
      "DROP TABLE files; CREATE TABLE files (user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY (user_id, hash))",
    );
    addUser(first, "hal", "hal-password");
    first.db.prepare("INSERT INTO files (user_id, hash) VALUES (1, ?)").run("a".repeat(64));
    first.db.close();
    const again = openData(old);
    expect(
      again.db
        .prepare("PRAGMA table_info(files)")
        .all()
        .map((c) => c.name),
    ).toContain("touched");
    expect(cleanFiles(again, { now: Date.now(), dryRun: true }).byAccount.hal!.files).toBe(1);
    again.db.close();
    rmSync(old, { recursive: true, force: true });
  });
});
