// A streaming transducer (NVIDIA's cache-aware FastConformer RNN-T, as
// sherpa-onnx exports it: encoder, decoder, joiner, tokens.txt): the sound fed
// a tenth of a second at a time, the text growing as it's said, a sentence
// ending where the model hears the speaker stop. Its features are
// kaldi-native-fbank's as sherpa-onnx sets them for NeMo models (128 mel bins,
// librosa's, a Hann window, 25 ms every 10 ms), so it reads as sherpa-onnx
// does; ONNX Runtime is given (web or node), so the same code runs in the page
// and in the desktop app.

import { RATE } from "./speech.ts";

const SHIFT = 160;
const LENGTH = 400;
const FFT = 512;
/** Mel bins unless a model says otherwise (Nemotron's; NeMo's older FastConformers have 80). */
const BINS = 128;

/** ONNX Runtime's Tensor and InferenceSession, as both onnxruntime-web and onnxruntime-node have them. */
export interface Ort {
  Tensor: new (
    type: "float32" | "int32" | "int64",
    data: Float32Array | Int32Array | BigInt64Array,
    dims: number[],
  ) => OrtTensor;
}
export interface OrtTensor {
  data: Float32Array | Int32Array | BigInt64Array;
  dims: readonly number[];
}
export interface OrtSession {
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
  inputNames: readonly string[];
  outputNames: readonly string[];
}

// ---- features

const slaney = (hz: number) =>
  hz < 1000 ? (3 * hz) / 200 : 15 + (27 * Math.log(hz / 1000)) / Math.log(6.4);
const unslaney = (mel: number) =>
  mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp(((mel - 15) * Math.log(6.4)) / 27);

/** librosa's mel filters (Slaney scale and norm), over the 257 bins of a 512-point FFT, 0 to 8000 Hz. */
function melBanks(bins: number): { first: number; weights: Float32Array }[] {
  const low = slaney(0);
  const high = slaney(8000);
  const delta = (high - low) / (bins + 1);
  const width = RATE / FFT;
  return Array.from({ length: bins }, (_, b) => {
    const [left, center, right] = [b, b + 1, b + 2].map((k) => unslaney(low + k * delta)) as [
      number,
      number,
      number,
    ];
    const w: number[] = [];
    let first = -1;
    for (let i = 0; i <= FFT / 2; i++) {
      const hz = width * i;
      if (hz > left && hz < right) {
        if (first === -1) first = i;
        w[i - first] =
          ((hz <= center ? (hz - left) / (center - left) : (right - hz) / (right - center)) * 2) /
          (right - left);
      }
    }
    return { first, weights: Float32Array.from(w) };
  });
}

const HANN = Float32Array.from(
  { length: LENGTH },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / LENGTH),
);
/** Each count of bins' filters, made once. */
const BANKS = new Map<number, ReturnType<typeof melBanks>>();
const banksOf = (bins: number) => {
  const banks = BANKS.get(bins);
  if (banks != null) return banks;
  BANKS.set(bins, melBanks(bins));
  return BANKS.get(bins)!;
};
// the FFT's twiddles and bit reversal
const COS = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / FFT));
const SIN = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / FFT));
const REV = Uint16Array.from({ length: FFT }, (_, i) => {
  let r = 0;
  for (let b = 0, x = i; b < 9; b++, x >>= 1) r = (r << 1) | (x & 1);
  return r;
});

/** The 257 bins' power of a 512-point frame. */
function power(frame: Float32Array): Float32Array {
  const re = new Float32Array(FFT);
  const im = new Float32Array(FFT);
  for (let i = 0; i < FFT; i++) re[REV[i]!] = frame[i]!;
  for (let size = 2; size <= FFT; size *= 2) {
    const half = size / 2;
    const step = FFT / size;
    for (let start = 0; start < FFT; start += size)
      for (let k = 0; k < half; k++) {
        const c = COS[k * step]!;
        const s = SIN[k * step]!;
        const a = start + k;
        const b = a + half;
        const tr = re[b]! * c - im[b]! * s;
        const ti = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
      }
  }
  const p = new Float32Array(FFT / 2 + 1);
  for (let i = 0; i <= FFT / 2; i++) p[i] = re[i]! * re[i]! + im[i]! * im[i]!;
  return p;
}

/** Log mel features of the sound, 10 ms apart, as it comes: frame f is centred on sample f * 160 + 80 (edges reflected). */
export class Features {
  readonly bins: number;
  private readonly banks: ReturnType<typeof melBanks>;
  constructor(bins = BINS) {
    this.bins = bins;
    this.banks = banksOf(bins);
  }
  private sound: number[] = [];
  /** The first sample still kept (frames before need none earlier). */
  private offset = 0;
  readonly frames: Float32Array[] = [];
  /** Frames dropped from the front of `frames` (they are numbered from the start). */
  dropped = 0;

  push(samples: Float32Array): void {
    for (const v of samples) this.sound.push(v);
    for (;;) {
      const f = this.dropped + this.frames.length;
      const start = f * SHIFT + SHIFT / 2 - LENGTH / 2;
      if (start + LENGTH > this.offset + this.sound.length) break;
      this.frames.push(this.frame(start));
    }
    // keep what the next frame needs
    const need = (this.dropped + this.frames.length) * SHIFT + SHIFT / 2 - LENGTH / 2;
    const cut = Math.max(0, need - this.offset);
    if (cut > RATE) {
      this.sound = this.sound.slice(cut);
      this.offset += cut;
    }
  }

  /** Frames before `index` are no longer needed. */
  forget(index: number): void {
    const n = index - this.dropped;
    if (n > 0) {
      this.frames.splice(0, n);
      this.dropped = index;
    }
  }

  private frame(start: number): Float32Array {
    const w = new Float32Array(FFT);
    const total = this.offset + this.sound.length;
    for (let s = 0; s < LENGTH; s++) {
      let i = start + s;
      // reflect at the start (the end is never reached before it's heard)
      if (i < 0) i = -i - 1;
      if (i >= total) i = 2 * total - 1 - i;
      w[s] = this.sound[i - this.offset] ?? 0;
    }
    // pre-emphasis, from the end (kaldi's), then the window
    for (let i = LENGTH - 1; i > 0; i--) w[i] = w[i]! - 0.97 * w[i - 1]!;
    w[0] = w[0]! - 0.97 * w[0]!;
    for (let i = 0; i < LENGTH; i++) w[i] = w[i]! * HANN[i]!;
    const p = power(w);
    const out = new Float32Array(this.bins);
    for (let b = 0; b < this.bins; b++) {
      const { first, weights } = this.banks[b]!;
      let e = 0;
      for (let k = 0; k < weights.length; k++) e += weights[k]! * p[first + k]!;
      out[b] = Math.log(Math.max(e, 1.1920929e-7));
    }
    return out;
  }
}

// ---- the transducer

export interface TransducerConfig {
  /** Frames an encoder call reads, and moves on by (the model's window_size and chunk_shift). */
  window: number;
  shift: number;
  /** Encoder frames per feature frame. */
  subsampling: number;
  /** Cache shapes: last channel [1, a, b, c], last time [1, a, c, d]. */
  channel: [number, number, number];
  time: [number, number, number];
  /** The decoder's LSTM: layers and size. */
  layers: number;
  hidden: number;
  /** Mel bins (128 when not said). */
  mels?: number;
  /**
   * The token a model writes where what was said ends (Parakeet's <EOU>), if
   * it has one: the sentence ends there, and the model starts over (its caches
   * and decoder carried on, it hears nothing more).
   */
  eou?: number;
  tokens: string[];
}

/** What the speaker has said of the sentence going on, and whether it ended (a pause, or 15 s). */
export interface Heard {
  text: string;
  /** Seconds since listening began, when the sentence began. */
  start: number;
  final: boolean;
}

export class Transducer {
  private features: Features;
  /** Feature frames the encoder has read since the sentence began. */
  private processed = 0;
  private sentenceFrom = 0;
  private tokens: number[] = [];
  private trailingBlanks = 0;
  /** The model wrote its end of what was said (`eou`) in the chunk just read. */
  private ended = false;
  private caches!: { channel: OrtTensor; time: OrtTensor; length: OrtTensor };
  private lstm!: [OrtTensor, OrtTensor];
  private decoderOut: OrtTensor | null = null;
  private readonly blank: number;
  private readonly ort: Ort;
  private readonly encoder: OrtSession;
  private readonly decoder: OrtSession;
  private readonly joiner: OrtSession;
  private readonly c: TransducerConfig;

  constructor(
    ort: Ort,
    encoder: OrtSession,
    decoder: OrtSession,
    joiner: OrtSession,
    c: TransducerConfig,
  ) {
    this.ort = ort;
    this.encoder = encoder;
    this.decoder = decoder;
    this.joiner = joiner;
    this.c = c;
    this.blank = c.tokens.length - 1;
    this.features = new Features(c.mels);
    this.reset();
  }

  /** Back to the start: no sound heard, nothing said (after timing it, say). */
  restart(): void {
    this.features = new Features(this.c.mels);
    this.processed = 0;
    this.sentenceFrom = 0;
    this.reset();
  }

  private reset(): void {
    const { Tensor } = this.ort;
    const [a, b, cc] = this.c.channel;
    const [ta, tb, tc] = this.c.time;
    this.caches = {
      channel: new Tensor("float32", new Float32Array(a * b * cc), [1, a, b, cc]),
      time: new Tensor("float32", new Float32Array(ta * tb * tc), [1, ta, tb, tc]),
      length: new Tensor("int64", new BigInt64Array(1), [1]),
    };
    const zeros = () =>
      new Tensor("float32", new Float32Array(this.c.layers * this.c.hidden), [
        this.c.layers,
        1,
        this.c.hidden,
      ]);
    this.lstm = [zeros(), zeros()];
    this.decoderOut = null;
    this.tokens = [];
    this.trailingBlanks = 0;
  }

  /** The sound's next part; what was heard as a result (each change of the sentence, and its end). */
  async push(sound: Float32Array): Promise<Heard[]> {
    this.features.push(sound);
    const out: Heard[] = [];
    const { window, shift } = this.c;
    while (
      this.features.dropped + this.features.frames.length >=
      this.sentenceFrom + this.processed + window
    ) {
      const before = this.tokens.length;
      await this.chunk(this.sentenceFrom + this.processed);
      this.processed += shift;
      const start = this.sentenceFrom * 0.01;
      if (this.tokens.length !== before) out.push({ text: this.text(), start, final: false });
      // an end: a pause after words (0.6 s), long silence (1.2 s), or a sentence of 15 s
      const silence = this.trailingBlanks * this.c.subsampling * 0.01;
      const length = this.processed * 0.01;
      const words = this.tokens.length > 0;
      const ended = this.ended;
      this.ended = false;
      if ((words && (silence >= 0.6 || ended)) || (!words && silence >= 1.2) || length >= 15) {
        if (words) out.push({ text: this.text(), start, final: true });
        this.sentenceFrom += this.processed;
        this.processed = 0;
        // only the sentence's words start over: the model goes on hearing as it was (its caches and decoder state
        // kept, as within a sentence). Starting it over cold, as sherpa-onnx does at an endpoint, loses the next
        // sentence's first words when the speaker goes straight on ("verse thirteen" heard as "Thirteen"): over a
        // sermon's first 15 minutes, 13.5% of words wrong where going on gets 3.5% (.cache/eval/gaps/nemo.mjs).
        this.tokens = [];
        this.trailingBlanks = 0;
      }
      this.features.forget(this.sentenceFrom + this.processed);
    }
    return out;
  }

  private text(): string {
    return (
      this.tokens
        .map((t) => this.c.tokens[t] ?? "")
        // a model's own marks (Parakeet's <EOU>, the end of what was said) aren't words
        .map((t) => (/^<[^>]*>$/.test(t) ? " " : t))
        .join("")
        .replace(/▁/g, " ")
        .trim()
        // the last sentence's punctuation, which the model (going on) may put at this one's start
        .replace(/^[.,;:!?]+\s*/, "")
    );
  }

  private async chunk(from: number): Promise<void> {
    const { Tensor } = this.ort;
    const { window } = this.c;
    // [1, 128, window]: the features, a column a frame
    const bins = this.features.bins;
    const x = new Float32Array(bins * window);
    for (let t = 0; t < window; t++) {
      const f = this.features.frames[from + t - this.features.dropped]!;
      for (let b = 0; b < bins; b++) x[b * window + t] = f[b]!;
    }
    const e = await this.encoder.run({
      audio_signal: new Tensor("float32", x, [1, bins, window]),
      length: new Tensor("int64", BigInt64Array.of(BigInt(window)), [1]),
      cache_last_channel: this.caches.channel,
      cache_last_time: this.caches.time,
      cache_last_channel_len: this.caches.length,
    });
    this.caches = {
      channel: e.cache_last_channel_next!,
      time: e.cache_last_time_next!,
      length: e.cache_last_channel_next_len!,
    };
    // [1, 1024, T]: each encoder frame, decoded greedily
    const enc = e.outputs!;
    const [, dim, frames] = enc.dims as [number, number, number];
    const data = enc.data as Float32Array;
    if (!this.decoderOut) await this.decode(this.tokens.at(-1) ?? this.blank);
    for (let t = 0; t < frames; t++) {
      const column = new Float32Array(dim);
      for (let d = 0; d < dim; d++) column[d] = data[d * frames + t]!;
      const frame = new Tensor("float32", column, [1, dim, 1]);
      for (let q = 0; q < 10; q++) {
        const logits = (
          await this.joiner.run({ encoder_outputs: frame, decoder_outputs: this.decoderOut! })
        ).outputs!.data as Float32Array;
        let y = 0;
        for (let i = 1; i < logits.length; i++) if (logits[i]! > logits[y]!) y = i;
        if (y === this.blank) {
          this.trailingBlanks++;
          break;
        }
        if (y === this.c.eou) {
          // the end of what was said: the model starts over, its caches and decoder from nothing (carried on, from
          // here it hears nothing more: Parakeet's encoder holds that it ended); this sentence's words end it
          const kept = this.tokens;
          this.reset();
          this.tokens = kept;
          this.ended = true;
          return;
        }
        this.tokens.push(y);
        this.trailingBlanks = 0;
        await this.decode(y);
      }
    }
  }

  private async decode(token: number): Promise<void> {
    const { Tensor } = this.ort;
    const [h, c] = this.decoder.inputNames.slice(2) as [string, string];
    const out = await this.decoder.run({
      targets: new Tensor("int32", Int32Array.of(token), [1, 1]),
      target_length: new Tensor("int32", Int32Array.of(1), [1]),
      [h]: this.lstm[0],
      [c]: this.lstm[1],
    });
    const names = this.decoder.outputNames;
    this.decoderOut = out[names[0]!]!;
    this.lstm = [out[names[2]!]!, out[names[3]!]!];
  }
}
