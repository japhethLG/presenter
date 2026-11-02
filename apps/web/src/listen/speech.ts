// Speech to text for listening for verses (docs/roadmap.md, 9), without the
// browser: the microphone's sound cut into pieces at the speaker's pauses, and
// a piece's text from the model's output. The listening frame (main.ts) and
// the test tool (tools/listen.mjs) both use it.
//
// The model is Meta's Omnilingual ASR, CTC 300M, as sherpa-onnx exports it
// (int8): 1,600 languages, Cebuano and English among them, one at a time or
// mixed, with no language to choose. It takes 16 kHz mono sound, normalized,
// and gives a character for every 20 ms.

export const RATE = 16000;

/** The model's characters by number (tokens.txt: "<character> <number>" a line; number 0 is CTC's blank). */
export function readTokens(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const i = line.lastIndexOf(" ");
    if (i >= 0) out[Number(line.slice(i + 1))] = line.slice(0, i);
  }
  return out;
}

/** Zero mean, unit variance: what the model was trained on. */
export function normalize(x: Float32Array): Float32Array {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length || 1;
  let variance = 0;
  for (const v of x) variance += (v - mean) ** 2;
  const sd = Math.sqrt(variance / (x.length || 1)) + 1e-5;
  return x.map((v) => (v - mean) / sd);
}

/** The text of the model's output (frames × characters): the likeliest character of each frame, repeats and blanks dropped. */
export function decode(logits: Float32Array, frames: number, tokens: string[]): string {
  const size = logits.length / frames;
  let text = "";
  let prev = -1;
  for (let f = 0; f < frames; f++) {
    let best = 0;
    let top = -Infinity;
    for (let k = 0, o = f * size; k < size; k++, o++)
      if (logits[o]! > top) {
        top = logits[o]!;
        best = k;
      }
    if (best !== prev && best !== 0) text += tokens[best] ?? "";
    prev = best;
  }
  // tokens.txt writes the space between words as a space of its own (4); "<unk>" and the like are dropped
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Word {
  word: string;
  /** Seconds from the start of the sound read. */
  start: number;
  end: number;
}

/** As decode, word by word, with when each was said (20 ms a frame): for reading again from the last word agreed on. */
export function decodeWords(logits: Float32Array, frames: number, tokens: string[]): Word[] {
  const size = logits.length / frames;
  const words: Word[] = [];
  let word: Word | null = null;
  let prev = -1;
  for (let f = 0; f < frames; f++) {
    let best = 0;
    let top = -Infinity;
    for (let k = 0, o = f * size; k < size; k++, o++)
      if (logits[o]! > top) {
        top = logits[o]!;
        best = k;
      }
    if (best !== prev && best !== 0) {
      const t = (tokens[best] ?? "").replace(/<[^>]*>/g, "");
      if (/^\s+$/.test(t)) word = null;
      else if (t) {
        if (!word) words.push((word = { word: "", start: f / 50, end: f / 50 }));
        word.word += t.trim();
        word.end = (f + 1) / 50;
      }
    } else if (best === prev && best !== 0 && word) word.end = (f + 1) / 50; // a sound held over several frames
    prev = best;
  }
  return words.filter((w) => w.word);
}

/**
 * LocalAgreement (as whisper_streaming does it): of two readings in a row of
 * the same sound, the words both begin with, in the same order, are settled;
 * the rest may yet change. How many of `next` are settled.
 */
export function agreed(previous: string[], next: string[]): number {
  let n = 0;
  while (n < previous.length && n < next.length && previous[n] === next[n]) n++;
  return n;
}

export interface Piece {
  /** Seconds since listening began. */
  start: number;
  sound: Float32Array;
}

const FRAME = RATE / 50; // 20 ms

/**
 * Cuts sound into pieces of speech at the speaker's pauses: a piece ends at a
 * pause of `pause` seconds once it is `least` long, or at the quietest moment
 * of its last two seconds once it is `most` long (the model takes up to 40 s;
 * shorter pieces come back sooner). Silence between pieces is dropped.
 *
 * Speech is sound well above the room's quiet, which it follows: the quietest
 * of the last few seconds, rising slowly so a noisy room isn't all speech.
 */
export class Pieces {
  private piece: number[] = [];
  private pieceStart = 0;
  private quietFor = 0;
  private heard = 0;
  private floor = 0.002;
  private loud: number[] = [];
  private partial: number[] = [];
  /** Sound kept from before speech began, so a piece doesn't start mid-word. */
  private before: number[] = [];

  private readonly options: { least: number; most: number; pause: number };
  private readonly onPiece: (piece: Piece) => void;

  constructor(onPiece: (piece: Piece) => void, options = { least: 4, most: 12, pause: 0.4 }) {
    this.onPiece = onPiece;
    this.options = options;
  }

  push(sound: Float32Array): void {
    for (const v of sound) {
      this.partial.push(v);
      if (this.partial.length === FRAME) {
        this.frame(this.partial);
        this.partial = [];
      }
    }
  }

  /** Ends the piece being heard, if any (listening stopped). */
  flush(): void {
    if (this.piece.length) this.cut(this.piece.length);
  }

  /** The piece being heard, so far, once a second of it is: to read early, before the speaker pauses. */
  current(): Piece | undefined {
    return this.piece.length >= RATE ? { start: this.pieceStart, sound: Float32Array.from(this.piece) } : undefined;
  }

  private frame(samples: number[]): void {
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / samples.length);
    this.heard += samples.length;
    // the room's quiet: the quietest 20 ms of the last 3 seconds, at least a little
    this.loud.push(rms);
    if (this.loud.length > 150) this.loud.shift();
    this.floor = Math.max(0.0005, Math.min(...this.loud) * 1.02 + 0.00001);
    const speech = rms > this.floor * 4 && rms > 0.003;

    if (!this.piece.length) {
      if (speech) {
        this.pieceStart = (this.heard - samples.length - this.before.length) / RATE;
        this.piece = [...this.before, ...samples];
        this.before = [];
        this.quietFor = 0;
      } else {
        this.before.push(...samples);
        if (this.before.length > FRAME * 10) this.before.splice(0, this.before.length - FRAME * 10);
      }
      return;
    }
    this.piece.push(...samples);
    this.quietFor = speech ? 0 : this.quietFor + samples.length / RATE;
    const seconds = this.piece.length / RATE;
    if (this.quietFor >= this.options.pause && seconds >= this.options.least) this.cut(this.piece.length);
    else if (this.quietFor >= 1.5)
      this.cut(this.piece.length); // a short phrase, then silence
    else if (seconds >= this.options.most) this.cut(this.quietest());
  }

  /** Where, in the last two seconds of the piece, it is quietest. */
  private quietest(): number {
    const from = Math.max(0, this.piece.length - 2 * RATE);
    let at = this.piece.length;
    let low = Infinity;
    for (let i = from; i + FRAME <= this.piece.length; i += FRAME) {
      let sum = 0;
      for (let k = i; k < i + FRAME; k++) sum += this.piece[k]! ** 2;
      if (sum < low) {
        low = sum;
        at = i + FRAME;
      }
    }
    return at;
  }

  private cut(at: number): void {
    const sound = Float32Array.from(this.piece.slice(0, at));
    const rest = this.piece.slice(at);
    const start = this.pieceStart;
    this.pieceStart += at / RATE;
    this.piece = rest;
    this.quietFor = 0;
    // a piece that is only a cough isn't worth the model's time
    if (sound.length >= RATE / 2) this.onPiece({ start, sound });
  }
}
