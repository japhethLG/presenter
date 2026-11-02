// Listening for verses (docs/roadmap.md, 9), in a frame of its own: the
// microphone, and the speech model in a worker (worker.ts). The operator
// window turns the text it hears into suggestions (listening.ts).
//
// The model runs on several threads, which need SharedArrayBuffer, so the
// frame is served with `Document-Isolation-Policy: isolate-and-credentialless`
// as LibreOffice's is (office/main.ts): only this frame is isolated. Without it
// (Firefox and Safari in 2026) the model runs on one thread, slower.
//
// The models' files (apps/web/listen.json: 40 MB to a gigabyte) come from the
// site: the browser keeps them in a cache of the worker's (Transformers.js's,
// for Whisper); the desktop app keeps them itself (its app:// pages fetch them
// through it). A model the desktop app runs natively is read there: the worker
// asks (`read`), and the operator window passes the piece on and the text back.
import { type ListenReply, type ListenRequest, MODELS, type WorkerRequest } from "./protocol.ts";
import { RATE } from "./speech.ts";

const reply = (message: ListenReply) => parent.postMessage(message, location.origin);

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (e: MessageEvent<ListenReply>) => (e.data.type === "read" ? parent.postMessage(e.data, location.origin, [e.data.sound.buffer]) : reply(e.data));
const toWorker = (m: WorkerRequest, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
worker.onerror = (e) => reply({ type: "failed", message: e.message || "the speech model's worker stopped" });

let audio: AudioContext | undefined;
let stream: MediaStream | undefined;

// Hands the microphone's sound on in pieces of about a tenth of a second, at 16 kHz (the context's rate).
const WORKLET = `registerProcessor("hear", class extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(${RATE / 10}); this.at = 0; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (input) for (let i = 0; i < input.length; i++) {
      this.buffer[this.at++] = input[i];
      if (this.at === this.buffer.length) { this.port.postMessage(this.buffer, [this.buffer.buffer]); this.buffer = new Float32Array(${RATE / 10}); this.at = 0; }
    }
    return true;
  }
});`;

async function start(device?: string): Promise<void> {
  stop();
  stream = await navigator.mediaDevices.getUserMedia({
    // the sound as it is: a church's mixer has done the rest, and the model was trained on sound like this
    audio: { deviceId: device ? { exact: device } : undefined, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  audio = new AudioContext({ sampleRate: RATE });
  await audio.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })));
  const node = new AudioWorkletNode(audio, "hear", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
  audio.createMediaStreamSource(stream).connect(node);
  worker.postMessage({ type: "port", port: node.port }, [node.port]);
  if (audio.state !== "running") await audio.resume();
  const track = stream.getAudioTracks()[0];
  reply({ type: "listening", device: track?.label ?? "" });
  track?.addEventListener("ended", () => (stop(), reply({ type: "failed", message: "The microphone went away." })));
}

function stop(): void {
  stream?.getTracks().forEach((t) => t.stop());
  void audio?.close();
  stream = undefined;
  audio = undefined;
  worker.postMessage({ type: "flush" });
}

async function devices(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices();
  reply({
    type: "devices",
    devices: all.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications").map((d, i) => ({ id: d.deviceId, name: d.label || `Microphone ${i + 1}` })),
  });
}

addEventListener("message", (e: MessageEvent<ListenRequest>) => {
  if (e.origin !== location.origin) return;
  const m = e.data;
  const failed = (err: unknown) => reply({ type: "failed", message: err instanceof Error ? (err.name === "NotAllowedError" ? "The microphone isn't allowed." : err.message) : String(err) });
  if (m.type === "load") {
    const model = MODELS.find((x) => x.id === m.model);
    if (!model) return reply({ type: "failed", message: `There's no speech model "${m.model}".` });
    // the desktop app keeps the files itself; a browser keeps them in the worker's cache, which it shouldn't clear
    const keep = location.protocol !== "app:";
    if (keep) void navigator.storage?.persist?.();
    // half the computer's cores, up to four: PowerPoint and the output need some too. One, where the frame isn't isolated.
    const threads = crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
    toWorker({ type: "load", model, base: new URL("listen/", location.href).href, keep, threads, device: m.device, language: m.language });
  } else if (m.type === "read-text" || m.type === "time") toWorker(m);
  else if (m.type === "start") start(m.device).catch(failed);
  else if (m.type === "stop") {
    stop();
    reply({ type: "stopped" });
  } else if (m.type === "devices") devices().catch(failed);
  else if (m.type === "hear") toWorker({ type: "sound", sound: m.sound }, [m.sound.buffer]);
});

reply({ type: "listen", state: typeof AudioWorkletNode === "function" && typeof WebAssembly === "object" ? "ready" : "unsupported", gpu: "gpu" in navigator });
