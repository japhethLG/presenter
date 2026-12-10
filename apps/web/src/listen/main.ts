// Listening for verses (docs/roadmap.md, 9), in a frame of its own: the
// microphone, and a worker (worker.ts) that cuts its sound and has Presenter
// Companion read it: the speech models run there, natively, never in the
// page. The worker asks (`companion`), the operator window passes the question
// on and the answer back. The operator window turns the text heard into
// suggestions (useListening.ts).
//
// The companion downloads a model's files (packages/listen/models.json: 330 MB to a
// gigabyte) the first time, from the site this page is from (the desktop
// app's pages: from the companion's own), and keeps them.
//
// A worker a model: two listen together ("both"), each hearing the microphone.
import {
  CHOICES,
  type ListenReply,
  type ListenRequest,
  partsOf,
  type WorkerRequest,
} from "@presenter/listen";
import { RATE } from "@presenter/listen";

const reply = (message: ListenReply, transfer: Transferable[] = []) =>
  parent.postMessage(message, location.origin, transfer);

interface Part {
  worker: Worker;
  model?: string;
}
const parts: Part[] = [];
/** What the workers asked the companion, by an id of the frame's (each worker numbers its own). */
const askedBy = new Map<number, { part: Part; id: number }>();
let lastAsked = 0;
/** Waiting for the parts of a model loading, and how many are ready. */
let loading: { model: string; ready: number } | undefined;

function newPart(): Part {
  const part: Part = {
    worker: new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
  };
  part.worker.onmessage = (e: MessageEvent<ListenReply>) => {
    const m = e.data;
    if (m.type === "companion") {
      const id = ++lastAsked;
      askedBy.set(id, { part, id: m.id });
      reply({ ...m, id }, "sound" in m.ask ? [m.ask.sound.buffer] : []);
    } else if (m.type === "loaded") {
      // the model asked for is ready once each of its parts is
      if (loading && ++loading.ready === parts.length) {
        reply({ ...m, model: loading.model });
        loading = undefined;
      }
    } else if (m.type === "level") {
      // the microphone is the same one: one worker tells its loudness
      if (part === parts[0]) reply(m);
    } else reply(m);
  };
  part.worker.onerror = (e) =>
    reply({ type: "failed", message: e.message || "the speech model's worker stopped" });
  return part;
}
parts.push(newPart());

const toAll = (m: WorkerRequest) => {
  parts.forEach((p) => {
    p.worker.postMessage(m);
  });
};

let audio: AudioContext | undefined;
let stream: MediaStream | undefined;

// Hands the microphone's sound on in pieces of about a tenth of a second, at 16 kHz (the context's rate), to each worker's port (sent it first).
const WORKLET = `registerProcessor("hear", class extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(${RATE / 10}); this.at = 0; this.outs = []; this.port.onmessage = (e) => { this.outs = e.data; }; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (input) for (let i = 0; i < input.length; i++) {
      this.buffer[this.at++] = input[i];
      if (this.at === this.buffer.length) {
        for (const out of this.outs) { const copy = this.buffer.slice(); out.postMessage(copy, [copy.buffer]); }
        this.at = 0;
      }
    }
    return true;
  }
});`;

async function start(device?: string): Promise<void> {
  stop();
  stream = await navigator.mediaDevices.getUserMedia({
    // the sound as it is: a church's mixer has done the rest, and the model was trained on sound like this
    audio: {
      deviceId: device ? { exact: device } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  audio = new AudioContext({ sampleRate: RATE });
  await audio.audioWorklet.addModule(
    URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })),
  );
  const node = new AudioWorkletNode(audio, "hear", {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: "explicit",
  });
  audio.createMediaStreamSource(stream).connect(node);
  // a channel a worker: the sound straight from the AudioWorklet to each
  const channels = parts.map(() => new MessageChannel());
  node.port.postMessage(
    channels.map((c) => c.port1),
    channels.map((c) => c.port1),
  );
  parts.forEach((p, i) => {
    p.worker.postMessage({ type: "port", port: channels[i]!.port2 }, [channels[i]!.port2]);
  });
  if (audio.state !== "running") await audio.resume();
  const track = stream.getAudioTracks()[0];
  reply({ type: "listening", device: track?.label ?? "" });
  track?.addEventListener("ended", () => {
    stop();
    reply({ type: "failed", message: "The microphone went away." });
  });
}

function stop(): void {
  stream?.getTracks().forEach((t) => {
    t.stop();
  });
  void audio?.close();
  stream = undefined;
  audio = undefined;
  toAll({ type: "flush" });
}

async function devices(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  reply({
    type: "devices",
    devices: all
      .filter(
        (d) =>
          d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications",
      )
      .map((d, i) => ({ id: d.deviceId, name: d.label || `Microphone ${i + 1}` })),
  });
}

addEventListener("message", (e: MessageEvent<ListenRequest>) => {
  if (e.origin !== location.origin) return;
  const m = e.data;
  const failed = (err: unknown) =>
    reply({
      type: "failed",
      message:
        err instanceof Error
          ? err.name === "NotAllowedError"
            ? "The microphone isn't allowed."
            : err.message
          : String(err),
    });
  if (m.type === "load") {
    const model = CHOICES.find((x) => x.id === m.model);
    if (!model) return reply({ type: "failed", message: `There's no speech model "${m.model}".` });
    const models = partsOf(model);
    // a worker a model: more for "both"; one fewer after, its memory let go
    while (parts.length < models.length) parts.push(newPart());
    for (const p of parts.splice(models.length)) p.worker.terminate();
    loading = { model: model.id, ready: 0 };
    const base = /^https?:$/.test(location.protocol)
      ? new URL("listen/", location.href).href
      : undefined;
    models.forEach((x, i) => {
      parts[i]!.model = x.id;
      parts[i]!.worker.postMessage({ type: "load", model: x, base } satisfies WorkerRequest);
    });
  } else if (m.type === "companion-answer") {
    const asked = askedBy.get(m.id);
    askedBy.delete(m.id);
    asked?.part.worker.postMessage({ ...m, id: asked.id } satisfies WorkerRequest);
  } else if (m.type === "time")
    (parts.find((p) => p.model === m.model) ?? parts[0])!.worker.postMessage({
      type: "time",
      seconds: m.seconds,
    } satisfies WorkerRequest);
  else if (m.type === "start") start(m.device).catch(failed);
  else if (m.type === "stop") {
    stop();
    reply({ type: "stopped" });
  } else if (m.type === "devices") devices().catch(failed);
  else if (m.type === "hear")
    parts.forEach((p, i) => {
      const sound = i === parts.length - 1 ? m.sound : m.sound.slice();
      p.worker.postMessage({ type: "sound", sound } satisfies WorkerRequest, [sound.buffer]);
    });
});

reply({ type: "listen", state: typeof AudioWorkletNode === "function" ? "ready" : "unsupported" });
