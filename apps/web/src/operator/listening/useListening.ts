// Listening for verses (docs/roadmap.md, 9), in the operator window: the
// listening frame (listen/main.ts) hears the preacher; what it hears becomes
// suggestions (core's Hearing), shown beside Preview. One click previews a
// suggestion; nothing goes live by itself, unless autopilot is on.
//
// The speech models run natively in Presenter Companion, never in the page:
// this window holds a connection to it a model, and passes on what the
// frame's workers ask. Without the companion (not running, too old, or on a
// computer it can't run them on), there's no listening: Listen says why.
import {
  Hearing,
  parsePassage,
  type Passage,
  type Suggestion,
  VerseIndex,
  type EwBible,
  type HeardContext,
} from "@presenter/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CompanionConnection,
  type CompanionStatus,
  companionKnown,
  companionStatus,
  startCompanion,
} from "../../shared/platform/companion.ts";
import { companionLacks, type Machine, YARDSTICK } from "../../listen/check.ts";
import {
  CHOICES,
  type CompanionAsk,
  DEFAULT_MODEL,
  type ListenModel,
  type ListenReply,
  type ListenRequest,
  MODELS,
  partsOf,
} from "@presenter/listen";
import { desktop } from "../../shared/platform/platform.ts";
import { device, saveDevice } from "../../shared/data/store.ts";

/** The model this computer listens with (Settings, Listening): a catalog model, or "both". */
export function listenChoice(): ListenModel {
  return (
    CHOICES.find((m) => m.id === device().listenModel) ??
    MODELS.find((m) => m.id === DEFAULT_MODEL)!
  );
}

/** Speed seen while listening, kept per model: seconds of work per second of speech. */
export function measuredPace(model: string): number | undefined {
  return device().listenMeasured?.[model];
}
function measure(model: string, took: number, seconds: number) {
  const d = device();
  const pace = took / Math.max(seconds, 0.5);
  const old = d.listenMeasured?.[model];
  saveDevice({
    ...d,
    listenMeasured: {
      ...d.listenMeasured,
      [model]: old === undefined ? pace : old * 0.8 + pace * 0.2,
    },
  });
}

export interface Heard extends Suggestion {
  id: number;
  /** When it was suggested (ms since 1970). */
  when: number;
  /** The model that heard it (two listen together: the first to suggest a verse shows it). */
  by?: string;
}

export interface Listening {
  state: "off" | "loading" | "listening" | "failed" | "unsupported";
  /** Why listening can't start here (no companion, an old one…); undefined when it can, or isn't known yet. */
  unavailable?: string;
  /** Downloading the model (in the companion): how far along. */
  progress?: { loaded: number; total: number };
  message?: string;
  /** The microphone's loudness, 0–1. */
  level: number;
  /** What was heard last, as it was read. */
  words: string;
  /** Newest first. */
  suggestions: Heard[];
  /** Pieces were skipped: this computer couldn't keep up. */
  behind: boolean;
  /** The microphone in use. */
  microphone: string;
  devices: { id: string; name: string }[];
  start(): void;
  stop(): void;
  /** Gets the model ready without listening (Settings: before a service), and times it. */
  prepare(): Promise<void>;
  listDevices(): void;
  clear(): void;
  /** Sound to hear as if from the microphone (16 kHz mono): tests. */
  hear(sound: Float32Array): void;
  /** The model loaded. */
  model?: string;
  /** Every reading of what was heard as it comes (of each model, early ones too): autopilot follows a passage being read with it. Returns how to stop. */
  onWords(listener: (model: string, text: string) => void): () => void;
  /** The system check: what this computer is, and how fast it reads (kept in its settings, `listenCheck`). */
  check(): Promise<Machine>;
}

let frame: Promise<HTMLIFrameElement> | null = null;
/** The frame's window, for telling its messages from others' (LibreOffice's frame says "failed" too). */
let frameWindow: Window | null = null;

/** The listening frame, started once. */
function listenFrame(): Promise<HTMLIFrameElement> {
  frame ??= new Promise<HTMLIFrameElement>((resolve, reject) => {
    const f = document.createElement("iframe");
    f.hidden = true;
    f.title = "Listening";
    f.allow = "microphone";
    f.src = new URL("listen.html", document.baseURI).href;
    const ready = (e: MessageEvent<ListenReply>) => {
      if (e.source !== f.contentWindow || e.origin !== location.origin || e.data.type !== "listen")
        return;
      removeEventListener("message", ready);
      if (e.data.state === "unsupported")
        reject(new Error("This browser can't listen: use Chrome or Edge, or the desktop app."));
      else resolve(f);
    };
    addEventListener("message", ready);
    f.addEventListener("error", () => reject(new Error("Listening couldn't be started.")));
    document.body.append(f);
    frameWindow = f.contentWindow;
  });
  frame.catch(() => (frame = null));
  return frame;
}

const send = (f: HTMLIFrameElement, m: ListenRequest, transfer: Transferable[] = []) =>
  f.contentWindow?.postMessage(m, location.origin, transfer);

/** A connection to the companion a model: a 1B reading a piece doesn't keep Nemotron's tenths of a second waiting. */
const links = new Map<string, Promise<CompanionConnection>>();
/** Downloading in the companion: each model's bytes so far, and of all. */
const downloading = new Map<string, { loaded: number; total: number }>();
let onDownload: (progress: { loaded: number; total: number }) => void = () => {};

function link(model: string): Promise<CompanionConnection> {
  let open = links.get(model);
  if (!open) {
    open = CompanionConnection.open().then((c) => {
      c.onListenProgress = (id, loaded, total) => {
        downloading.set(id, { loaded, total });
        const all = [...downloading.values()];
        onDownload({
          loaded: all.reduce((n, x) => n + x.loaded, 0),
          total: all.reduce((n, x) => n + x.total, 0),
        });
      };
      c.onClose = () => links.delete(model);
      return c;
    });
    open.catch(() => links.delete(model));
    links.set(model, open);
  }
  return open;
}

/** The connections closed: the companion may let the models go, once unused a while (apps/companion/listen.ts). */
function closeLinks() {
  for (const open of links.values()) void open.then((c) => c.close()).catch(() => {});
  links.clear();
}

/** Tests and checks running (Load and test, Check this computer): their connections stay open. */
let testing = 0;
/** The connections' closing, a while after listening stopped: cancelled if listening or a test starts. */
let closing: ReturnType<typeof setTimeout> | undefined;
const cancelClosing = () => clearTimeout(closing);
function closeLinksSoon(listening: () => boolean) {
  cancelClosing();
  closing = setTimeout(() => !listening() && !testing && closeLinks(), 5000);
}

/**
 * Runs a test of the models with their connections kept open throughout, then lets them close
 * as after listening. (Closing them mid-test made it fail with "the companion went away".)
 */
async function keepingLinks<T>(run: () => Promise<T>, listening: () => boolean): Promise<T> {
  cancelClosing();
  testing++;
  try {
    return await run();
  } finally {
    testing--;
    if (!listening()) closeLinksSoon(listening);
  }
}

/** Asks the companion what a worker asked; the sound, if any, as the binary message after. */
async function askCompanion(ask: CompanionAsk): Promise<Record<string, unknown>> {
  // reading follows loading on the same connection: with it gone, so is the model (a companion started again has none loaded)
  if (!links.has(ask.model) && ask.cmd !== "listen-load" && ask.cmd !== "listen-time")
    throw new Error("the companion went away");
  const c = await link(ask.model);
  if ("sound" in ask) {
    const { sound, ...rest } = ask;
    return (await c.send(
      rest,
      new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength),
    )) as Record<string, unknown>;
  }
  return (await c.send(ask)) as Record<string, unknown>;
}

/** The companion as the check sees it: running or not, and what it runs. An older one runs none. */
const companionOf = (status: CompanionStatus | null): Machine["companion"] =>
  status
    ? { models: status.listening?.models ?? [], native: status.listening?.native ?? true }
    : undefined;

/** The companion, running (the desktop app starts it; a website can't unasked), or null. */
async function companionHere(): Promise<CompanionStatus | null> {
  return (await companionStatus()) ?? (desktop?.companion ? await startCompanion() : null);
}

/** The same verses: two models heard the same thing. */
const same = (a: Passage, b: Passage) => JSON.stringify(a) === JSON.stringify(b);

/** A chip that only said the chapter, made more of by what came right after (the verse): replaced. */
const within = (a: Passage, b: Passage) => a.book === b.book && a.from.chapter === b.from.chapter;

/** `liveBible` and `livePassage`: the verses shown live, if any (a verse of them may be said alone next). */
export function useListening({
  bibles,
  defaultBible,
  liveBible,
  livePassage,
}: {
  bibles: Map<string, EwBible>;
  /** The account's default Bible: suggestions are in it unless this computer chose another for listening. */
  defaultBible?: string;
  liveBible?: string;
  livePassage?: string;
}): Listening & { bible?: EwBible } {
  const [state, setState] = useState<Listening["state"]>("off");
  const [unavailable, setUnavailable] = useState<string>();
  const [progress, setProgress] = useState<Listening["progress"]>();
  const [message, setMessage] = useState<string>();
  const [level, setLevel] = useState(0);
  const [words, setWords] = useState("");
  const [suggestions, setSuggestions] = useState<Heard[]>([]);
  const [behind, setBehind] = useState(false);
  const [microphone, setMicrophone] = useState("");
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [model, setModel] = useState<string>();
  const using = useRef<ListenModel>(listenChoice());
  /** Listening, or starting to (Listen pressed, not yet stopped or failed). */
  const active = useRef(false);
  /** What each model listening heard so far (two, together). */
  const hearings = useRef(new Map<string, Hearing>());
  const lastAt = useRef(0);
  const nextId = useRef(1);

  // whether the companion is here to listen: looked for now, when the window comes back, and every 20 s
  // (a website only once it's known here: looking for it makes Chrome ask the user, companion.ts companionKnown)
  useEffect(() => {
    let gone = false;
    const look = async () => {
      const known = companionKnown();
      const why = companionLacks(companionOf(known ? await companionStatus() : null));
      if (!gone) setUnavailable(why);
    };
    void look();
    const timer = setInterval(() => void look(), 20_000);
    addEventListener("focus", look);
    return () => {
      gone = true;
      clearInterval(timer);
      removeEventListener("focus", look);
    };
  }, []);

  // the Bible suggestions are in: the one chosen for listening, else the default one
  const bibleId =
    device().listenBible && bibles.has(device().listenBible!)
      ? device().listenBible!
      : defaultBible;
  const bible = bibleId ? bibles.get(bibleId) : undefined;

  const books = bible?.books;
  // quotes are found in every Bible there is (a KJV quote in a Cebuano Bible's operator), built when listening starts
  const indexFor = useMemo(() => {
    let built: VerseIndex | undefined;
    return () =>
      (built ??= new VerseIndex(
        [...bibles.values()].flatMap((b) => b.books.flatMap((x) => b.bookVerses(x.number))),
      ));
  }, [bibles]);

  // the passage shown live: a verse of it may be said alone next
  const reading = useMemo((): HeardContext | undefined => {
    const b = liveBible ? bibles.get(liveBible) : undefined;
    const p = b && livePassage ? parsePassage(livePassage, b.books) : undefined;
    return p ? { book: p.book, chapter: p.from.chapter } : undefined;
  }, [liveBible, livePassage, bibles]);
  useEffect(() => {
    if (reading) for (const h of hearings.current.values()) h.reading(reading, lastAt.current);
  }, [reading]);
  // a model's Hearing is made the first time it hears
  const booksNow = useRef(books);
  booksNow.current = books;
  const readingNow = useRef(reading);
  readingNow.current = reading;
  const hearingOf = useCallback(
    (model: string) => {
      let h = hearings.current.get(model);
      if (!h && booksNow.current) {
        h = new Hearing(booksNow.current, indexFor());
        if (readingNow.current) h.reading(readingNow.current, lastAt.current);
        hearings.current.set(model, h);
      }
      return h;
    },
    [indexFor],
  );

  const wordsListeners = useRef(new Set<(model: string, text: string) => void>());
  const onWords = useCallback((listener: (model: string, text: string) => void) => {
    wordsListeners.current.add(listener);
    return () => void wordsListeners.current.delete(listener);
  }, []);

  const onHeard = useCallback(
    (model: string, text: string, at: number, final: boolean, shown = text) => {
      lastAt.current = Math.max(lastAt.current, at);
      for (const listener of wordsListeners.current) listener(model, shown);
      // two together: Nemotron's words are shown (word by word), the 1B's only make suggestions
      const parts = partsOf(using.current);
      if (
        parts.length < 2 ||
        (parts.find((m) => m.family === "transducer") ?? parts[0])!.id === model
      )
        setWords(shown);
      const found = hearingOf(model)?.add(text, at, final) ?? [];
      if (!found.length) return;
      setSuggestions((old) => {
        let list = old;
        for (const s of found) {
          const now = Date.now();
          // the other model suggested it already: the first to is the one shown
          if (
            list.some((x) => x.by !== model && now - x.when < 30_000 && same(x.passage, s.passage))
          )
            continue;
          // only the chapter of a verse suggested lately (by either: a sentence cut after "chapter three"): nothing more
          if (
            s.kind === "chapter" &&
            list.some(
              (x) => x.kind !== "chapter" && now - x.when < 120_000 && within(x.passage, s.passage),
            )
          )
            continue;
          // "John chapter three" then, a moment later, "verse sixteen": one chip, the verse
          const top = list[0];
          if (
            top &&
            top.kind === "chapter" &&
            now - top.when < 15_000 &&
            within(top.passage, s.passage)
          )
            list = list.slice(1);
          list = [{ ...s, id: nextId.current++, when: now, by: model }, ...list].slice(0, 30);
        }
        return list;
      });
    },
    [hearingOf],
  );

  useEffect(() => {
    const listen = (e: MessageEvent<ListenReply>) => {
      // its window, not `instanceof Window`: a frame's window is of another realm
      if (e.origin !== location.origin || !frameWindow || e.source !== frameWindow) return;
      const m = e.data;
      if (!m || typeof m !== "object" || !("type" in m)) return;
      if (m.type === "progress") setProgress({ loaded: m.loaded, total: m.total });
      else if (m.type === "loaded") {
        setProgress(undefined);
        setModel(m.model);
      } else if (m.type === "companion") {
        // what a worker asks of the companion goes to it, the answer back to the frame
        const f = frameWindow;
        askCompanion(m.ask).then(
          (result) =>
            f?.postMessage(
              { type: "companion-answer", id: m.id, result } satisfies ListenRequest,
              location.origin,
            ),
          (err: unknown) =>
            f?.postMessage(
              {
                type: "companion-answer",
                id: m.id,
                error: err instanceof Error ? err.message : String(err),
              } satisfies ListenRequest,
              location.origin,
            ),
        );
      } else if (m.type === "listening") {
        setState("listening");
        setMicrophone(m.device);
      }
      // the microphone stopped: off, unless it was stopped for a failure, whose reason stays in the strip till Stop
      else if (m.type === "stopped") setState((s) => (s === "failed" ? s : "off"));
      else if (m.type === "level") setLevel(m.level);
      else if (m.type === "heard") {
        // early, only the words two readings agreed on make suggestions (a word misheard once isn't a verse); the rest is shown
        onHeard(m.model, m.final ? m.text : (m.settled ?? m.text), m.at, m.final, m.text);
        if (m.final) measure(m.model, m.took, m.seconds);
      } else if (m.type === "behind") setBehind(true);
      else if (m.type === "devices") setDevices(m.devices);
      else if (m.type === "failed") {
        // the first failure while listening stops it (the microphone too) and says why; the companion's requests
        // still on their way fail after it, and a check's or a download's failure is told by its own promise
        if (!active.current) return;
        active.current = false;
        const gone = /companion (went away|can't be reached)/.test(m.message);
        void frame?.then((f) => send(f, { type: "stop" }));
        setState("failed");
        setMessage(gone ? "Presenter Companion stopped: listening needs it running." : m.message);
        if (gone) setUnavailable(companionLacks(undefined));
      }
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  }, [onHeard]);

  /** The frame with a model loaded in the companion: this computer's choice, or the one asked for. */
  const loaded = useCallback(async (asked?: ListenModel) => {
    const choice = asked ?? listenChoice();
    const lacks = companionLacks(companionOf(await companionHere()), choice);
    setUnavailable(companionLacks(companionOf(await companionStatus())));
    if (lacks) throw new Error(lacks);
    downloading.clear();
    onDownload = (p) => setProgress(p);
    using.current = choice;
    const f = await listenFrame();
    await new Promise<void>((resolve, reject) => {
      const done = (e: MessageEvent<ListenReply>) => {
        if (e.source !== f.contentWindow) return;
        if (e.data.type === "loaded") resolve();
        else if (e.data.type === "failed") reject(new Error(e.data.message));
        else return;
        removeEventListener("message", done);
      };
      addEventListener("message", done);
      send(f, { type: "load", model: choice.id });
    });
    return f;
  }, []);

  const start = useCallback(() => {
    if (!books) {
      setState("failed");
      setMessage("Import a Bible first: suggestions are verses of it.");
      return;
    }
    active.current = true;
    cancelClosing();
    setState("loading");
    setMessage(undefined);
    setBehind(false);
    setWords("");
    void (async () => {
      try {
        const f = await loaded();
        hearings.current.clear();
        lastAt.current = 0;
        send(f, { type: "start", device: device().listenDevice });
      } catch (e) {
        setState(e instanceof Error && /browser/.test(e.message) ? "unsupported" : "failed");
        setMessage(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [books, loaded]);

  const stop = useCallback(() => {
    active.current = false;
    void frame?.then((f) => send(f, { type: "stop" }));
    // the sentence going on finished first; listening again soon after finds the models still loaded there
    closeLinksSoon(() => active.current);
    setState("off");
    setLevel(0);
  }, []);

  /** The loaded model's (of two, `model`'s) time to read `seconds` of sound, in the companion. */
  const time = useCallback(async (seconds: number, model?: string) => {
    const f = await listenFrame();
    return new Promise<number>((resolve, reject) => {
      const done = (e: MessageEvent<ListenReply>) => {
        if (e.source !== f.contentWindow) return;
        if (e.data.type === "timed") resolve(e.data.took);
        else if (e.data.type === "failed") reject(new Error(e.data.message));
        else return;
        removeEventListener("message", done);
      };
      addEventListener("message", done);
      send(f, { type: "time", seconds, model });
    });
  }, []);

  const prepare = useCallback(async () => {
    setMessage(undefined);
    try {
      await keepingLinks(
        async () => {
          await loaded();
          // how fast the companion reads it here (each model of two), for the system check
          for (const m of partsOf(using.current)) {
            await time(2, m.id);
            measure(m.id, await time(6, m.id), 6);
          }
        },
        () => active.current,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, [loaded, time]);

  const check = useCallback(() => keepingLinks(checkMachine, () => active.current), [loaded, time]);

  const checkMachine = async (): Promise<Machine> => {
    // the companion knows the computer, and which models it runs
    const status = await companionHere();
    const companion = companionOf(status);
    const lacks = companionLacks(companion);
    setUnavailable(lacks);
    if (lacks) throw new Error(lacks);
    // the 300M times it: once to warm up, then 8 s of sound, against an M4's
    await loaded(MODELS.find((m) => m.id === DEFAULT_MODEL));
    await time(3);
    const speed = YARDSTICK / ((await time(8)) / 8);
    // the model chosen is loaded again when listening starts
    using.current = listenChoice();
    const machine: Machine = {
      memoryGB: status?.listening?.memoryGB,
      cpus: status?.listening?.cpus ?? navigator.hardwareConcurrency ?? 2,
      companion,
      speed,
    };
    saveDevice({ ...device(), listenCheck: machine });
    return machine;
  };

  const listDevices = useCallback(
    () => void listenFrame().then((f) => send(f, { type: "devices" })),
    [],
  );
  const hear = useCallback(
    (sound: Float32Array) =>
      void listenFrame().then((f) => send(f, { type: "hear", sound }, [sound.buffer])),
    [],
  );
  const clear = useCallback(() => setSuggestions([]), []);

  return {
    state,
    unavailable,
    progress,
    message,
    level,
    words,
    suggestions,
    behind,
    microphone,
    devices,
    start,
    stop,
    prepare,
    listDevices,
    clear,
    hear,
    bible,
    model,
    check,
    onWords,
  };
}

/** The microphone and Bible chosen for listening, on this device. */
export function chooseListening(choice: { listenDevice?: string; listenBible?: string }) {
  saveDevice({ ...device(), ...choice });
}
