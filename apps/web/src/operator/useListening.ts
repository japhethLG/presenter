// Listening for verses (docs/roadmap.md, 9), in the operator window: the
// listening frame (listen/main.ts) hears the preacher; what it hears becomes
// suggestions (core's Hearing), shown beside Preview. One click previews a
// suggestion; nothing goes live by itself.
import { Hearing, parsePassage, type Passage, type Suggestion, VerseIndex, type EwBible, type HeardContext } from "@ewport/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Machine, YARDSTICK } from "../listen/check.ts";
import { DEFAULT_MODEL, type ListenDevice, type ListenModel, type ListenReply, type ListenRequest, MODELS } from "../listen/protocol.ts";
import { desktop } from "../platform.ts";
import { device, saveDevice } from "../store.ts";

/** The model this computer listens with, how it runs it, and Whisper's language (Settings, Listening). */
export interface ListenChoice {
  model: ListenModel;
  device: ListenDevice;
  language: string;
}
export function listenChoice(): ListenChoice {
  const d = device();
  const model = MODELS.find((m) => m.id === d.listenModel) ?? MODELS.find((m) => m.id === DEFAULT_MODEL)!;
  return { model, device: d.listenRun && runsOn(model, d.listenRun) ? d.listenRun : defaultDevice(model), language: d.listenLanguage ?? "en" };
}
/** Whether a model can run so: natively only in the desktop app. */
export const runsOn = (m: ListenModel, how: ListenDevice) =>
  how === "native" ? Boolean(desktop?.listen) && m.runs.includes("native") : how === "webgpu" ? m.runs.includes("gpu") : m.runs.includes("browser");
const defaultDevice = (m: ListenModel): ListenDevice => (m.runs.includes("browser") ? "wasm" : m.runs.includes("gpu") ? "webgpu" : "native");

/** Speed seen while listening, kept per model and way of running: seconds per second of speech, or per reading (Whisper). */
export function measuredPace(model: string, how: ListenDevice): number | undefined {
  return device().listenMeasured?.[`${model}:${how}`];
}
function measure(model: ListenModel, how: ListenDevice, took: number, seconds: number) {
  const d = device();
  const key = `${model.id}:${how}`;
  const pace = model.family === "whisper" ? took : took / Math.max(seconds, 0.5);
  const old = d.listenMeasured?.[key];
  saveDevice({ ...d, listenMeasured: { ...d.listenMeasured, [key]: old === undefined ? pace : old * 0.8 + pace * 0.2 } });
}

export interface Heard extends Suggestion {
  id: number;
  /** When it was suggested (ms since 1970). */
  when: number;
}

export interface Listening {
  state: "off" | "loading" | "listening" | "failed" | "unsupported";
  /** Downloading the model: how far along. */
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
  /** Gets the model ready without listening (Settings: before a service). */
  prepare(): Promise<void>;
  listDevices(): void;
  clear(): void;
  /** Sound to hear as if from the microphone (16 kHz mono): tests. */
  hear(sound: Float32Array): void;
  /** The model loaded, and how it runs. */
  model?: { id: string; device: ListenDevice; threads: number };
  /** Loads a model as asked (the system check's trial), or this computer's choice. */
  load(choice?: Partial<ListenChoice>): Promise<void>;
  /** The system check: what this computer is, and how fast it reads (kept in its settings, `listenCheck`). */
  check(): Promise<Machine>;
}

let frame: Promise<HTMLIFrameElement> | null = null;
/** The frame's window, for telling its messages from others' (LibreOffice's frame says "failed" too). */
let frameWindow: Window | null = null;
/** Whether the frame has WebGPU. */
let frameGpu = false;

/** The listening frame, started once. */
function listenFrame(): Promise<HTMLIFrameElement> {
  frame ??= new Promise<HTMLIFrameElement>((resolve, reject) => {
    const f = document.createElement("iframe");
    f.hidden = true;
    f.title = "Listening";
    f.allow = "microphone";
    f.src = new URL("listen.html", document.baseURI).href;
    const ready = (e: MessageEvent<ListenReply>) => {
      if (e.source !== f.contentWindow || e.origin !== location.origin || e.data.type !== "listen") return;
      removeEventListener("message", ready);
      frameGpu = e.data.gpu;
      if (e.data.state === "unsupported") reject(new Error("This browser can't listen: use Chrome or Edge, or the desktop app."));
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

const send = (f: HTMLIFrameElement, m: ListenRequest, transfer: Transferable[] = []) => f.contentWindow?.postMessage(m, location.origin, transfer);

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
  const [progress, setProgress] = useState<Listening["progress"]>();
  const [message, setMessage] = useState<string>();
  const [level, setLevel] = useState(0);
  const [words, setWords] = useState("");
  const [suggestions, setSuggestions] = useState<Heard[]>([]);
  const [behind, setBehind] = useState(false);
  const [microphone, setMicrophone] = useState("");
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [model, setModel] = useState<Listening["model"]>();
  const using = useRef<ListenChoice>(listenChoice());
  const hearing = useRef<Hearing | null>(null);
  const lastAt = useRef(0);
  const nextId = useRef(1);

  // the Bible suggestions are in: the one chosen for listening, else the default one
  const bibleId = device().listenBible && bibles.has(device().listenBible!) ? device().listenBible! : defaultBible;
  const bible = bibleId ? bibles.get(bibleId) : undefined;

  const books = bible?.books;
  // quotes are found in every Bible there is (a KJV quote in a Cebuano Bible's operator), built when listening starts
  const indexFor = useMemo(() => {
    let built: VerseIndex | undefined;
    return () => (built ??= new VerseIndex([...bibles.values()].flatMap((b) => b.books.flatMap((x) => b.bookVerses(x.number)))));
  }, [bibles]);

  // the passage shown live: a verse of it may be said alone next
  const reading = useMemo((): HeardContext | undefined => {
    const b = liveBible ? bibles.get(liveBible) : undefined;
    const p = b && livePassage ? parsePassage(livePassage, b.books) : undefined;
    return p ? { book: p.book, chapter: p.from.chapter } : undefined;
  }, [liveBible, livePassage, bibles]);
  useEffect(() => {
    if (reading) hearing.current?.reading(reading, lastAt.current);
  }, [reading]);

  const onHeard = useCallback((text: string, at: number, final: boolean, shown = text) => {
    lastAt.current = at;
    setWords(shown);
    const found = hearing.current?.add(text, at, final) ?? [];
    if (!found.length) return;
    setSuggestions((old) => {
      let list = old;
      for (const s of found) {
        const now = Date.now();
        // "John chapter three" then, a moment later, "verse sixteen": one chip, the verse
        const top = list[0];
        if (top && top.kind === "chapter" && now - top.when < 15_000 && within(top.passage, s.passage)) list = list.slice(1);
        list = [{ ...s, id: nextId.current++, when: now }, ...list].slice(0, 30);
      }
      return list;
    });
  }, []);

  useEffect(() => {
    const listen = (e: MessageEvent<ListenReply>) => {
      // its window, not `instanceof Window`: a frame's window is of another realm
      if (e.origin !== location.origin || !frameWindow || e.source !== frameWindow) return;
      const m = e.data;
      if (!m || typeof m !== "object" || !("type" in m)) return;
      if (m.type === "progress") setProgress({ loaded: m.loaded, total: m.total });
      else if (m.type === "loaded") {
        setProgress(undefined);
        setModel({ id: m.model, device: m.device, threads: m.threads });
      } else if (m.type === "read") {
        // a model the desktop app runs natively: the piece goes to it, its text back to the frame
        const f = frameWindow;
        const answer = (out?: { text: string; words?: { word: string; start: number; end: number }[] }, error?: string) =>
          f?.postMessage({ type: "read-text", id: m.id, text: out?.text, words: out?.words, error } satisfies ListenRequest, location.origin);
        if (!desktop?.listen) answer(undefined, "Only the desktop app runs models natively.");
        else
          desktop.listen.read(using.current.model.id, m.sound).then(
            (out) => answer(typeof out === "string" ? { text: out } : out),
            (err: unknown) => answer(undefined, err instanceof Error ? err.message : String(err)),
          );
      } else if (m.type === "listening") {
        setState("listening");
        setMicrophone(m.device);
      } else if (m.type === "stopped") setState("off");
      else if (m.type === "level") setLevel(m.level);
      else if (m.type === "heard") {
        // early, only the words two readings agreed on make suggestions (a word misheard once isn't a verse); the rest is shown
        onHeard(m.final ? m.text : (m.settled ?? m.text), m.at, m.final, m.text);
        if (m.final) measure(using.current.model, using.current.device, m.took, m.seconds);
      } else if (m.type === "behind") setBehind(true);
      else if (m.type === "devices") setDevices(m.devices);
      else if (m.type === "failed") {
        setState("failed");
        setMessage(m.message);
      }
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  }, [onHeard]);

  /** The frame with a model loaded: this computer's choice, or the one asked for. */
  const loaded = useCallback(async (asked?: Partial<ListenChoice>) => {
    const choice = { ...listenChoice(), ...asked };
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
      send(f, { type: "load", model: choice.model.id, device: choice.device, language: choice.language });
    });
    return f;
  }, []);

  const start = useCallback(() => {
    if (!books) {
      setState("failed");
      setMessage("Import a Bible first: suggestions are verses of it.");
      return;
    }
    setState("loading");
    setMessage(undefined);
    setBehind(false);
    setWords("");
    void (async () => {
      try {
        const f = await loaded();
        hearing.current = new Hearing(books, indexFor());
        lastAt.current = 0;
        if (reading) hearing.current.reading(reading, 0);
        send(f, { type: "start", device: device().listenDevice });
      } catch (e) {
        setState(e instanceof Error && /browser/.test(e.message) ? "unsupported" : "failed");
        setMessage(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [books, indexFor, loaded, reading]);

  const stop = useCallback(() => {
    void frame?.then((f) => send(f, { type: "stop" }));
    setState("off");
    setLevel(0);
  }, []);

  const prepare = useCallback(async () => {
    setMessage(undefined);
    try {
      await loaded();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, [loaded]);

  const load = useCallback(
    async (asked?: Partial<ListenChoice>) => {
      setMessage(undefined);
      try {
        await loaded(asked);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : String(e));
        throw e;
      }
    },
    [loaded],
  );

  /** The loaded model's time to read `seconds` of sound. */
  const time = useCallback(async (seconds: number) => {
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
      send(f, { type: "time", seconds });
    });
  }, []);

  const check = useCallback(async (): Promise<Machine> => {
    const system = await desktop?.listen?.system();
    const yardstick = MODELS.find((m) => m.id === DEFAULT_MODEL)!;
    const speed: Machine["speed"] = {};
    for (const how of ["wasm", ...(system?.native ? ["native" as const] : [])] as const) {
      await loaded({ model: yardstick, device: how });
      // once to warm up, then timed
      await time(3);
      const took = await time(8);
      speed[how] = YARDSTICK[how] / (took / 8);
    }
    // the model chosen is loaded again when listening starts
    using.current = listenChoice();
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const machine: Machine = {
      memoryGB: system?.memoryGB,
      memoryAtLeastGB: system ? undefined : memory,
      cpus: system?.cpus ?? navigator.hardwareConcurrency ?? 2,
      gpu: frameGpu,
      native: Boolean(system?.native),
      speed,
    };
    saveDevice({ ...device(), listenCheck: machine });
    return machine;
  }, [loaded, time]);

  const listDevices = useCallback(() => void listenFrame().then((f) => send(f, { type: "devices" })), []);
  const hear = useCallback((sound: Float32Array) => void listenFrame().then((f) => send(f, { type: "hear", sound }, [sound.buffer])), []);
  const clear = useCallback(() => setSuggestions([]), []);

  return { state, progress, message, level, words, suggestions, behind, microphone, devices, start, stop, prepare, listDevices, clear, hear, bible, model, load, check };
}

/** The microphone and Bible chosen for listening, on this device. */
export function chooseListening(choice: { listenDevice?: string; listenBible?: string }) {
  saveDevice({ ...device(), ...choice });
}
