// Speech to text for listening for verses (docs/roadmap.md, 9), without the
// browser: the microphone's sound cut into pieces at the speaker's pauses, and
// a piece's text from the model's output. The listening frame (main.ts) and
// the test tool (tools/dev/listen.mjs) both use it.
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
        if (!word) {
          word = { word: "", start: f / 50, end: f / 50 };
          words.push(word);
        }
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

/**
 * The piece going on, read early word by word (LocalAgreement): the words two
 * readings in a row agree on are settled, and later readings start at the last
 * settled word, a second before it for context, so each costs about the same
 * however long the piece runs. Omnilingual's words, with when each was said.
 * The listening worker and tools/dev/listen.mjs --stream both read through it.
 */
export class EarlyReading {
  private s: { piece: number; settled: string[]; until: number; tentative: Word[] } | null = null;

  /**
   * Where a reading of the piece going on starts, in seconds into it: a second
   * before the last word settled, but never more sound than this computer
   * reads (at `pace` seconds per second) in `budget` seconds, nor so little
   * that words are cut. The full reading, at the pause, makes up any gap.
   */
  from(now: Piece, pace: number, budget: number): number {
    const length = now.sound.length / RATE;
    const until = this.s?.piece === now.start ? this.s.until : 0;
    const most = Math.min(8, Math.max(3, budget / Math.max(pace, 0.01)));
    return Math.max(0, until - 1, length - most);
  }

  /**
   * A reading of the piece from `from` seconds into it: the words settled so
   * far, those shown (settled, then the rest), and `sure`: settled, then the
   * rest but the last word, which the reading may have cut (a reference said
   * in full is acted on without waiting for the next reading to agree).
   */
  take(now: Piece, from: number, words: Word[]): { settled: string; shown: string; sure: string } {
    if (this.s?.piece !== now.start)
      this.s = { piece: now.start, settled: [], until: 0, tentative: [] };
    const s = this.s;
    // compared over the sound both readings read (a word cut at this window's start may read differently)
    const edge = from === 0 ? -Infinity : from + 0.2;
    // words this reading no longer sees, never agreed on, are taken as last read: they won't be read again
    // before the pause ("ang mateo 633", read a little differently each time, left behind for ten seconds)
    const passed = s.tentative.filter((w) => w.start < edge);
    if (passed.length) {
      s.settled.push(...passed.map((w) => w.word));
      s.until = passed[passed.length - 1]!.end;
    }
    // the words after those settled (the second of context before them is read again, and left out)
    const fresh = words
      .map((w) => ({ ...w, start: w.start + from, end: w.end + from }))
      .filter((w) => (w.start + w.end) / 2 > s.until);
    const before = s.tentative.filter((w) => w.start >= edge).map((w) => w.word);
    const now2 = fresh.filter((w) => w.start >= edge);
    const n = agreed(
      before,
      now2.map((w) => w.word),
    );
    if (n) {
      s.settled.push(...now2.slice(0, n).map((w) => w.word));
      s.until = now2[n - 1]!.end;
    }
    s.tentative = fresh.filter((w) => (w.start + w.end) / 2 > s.until);
    const rest = s.tentative.map((w) => w.word);
    return {
      settled: s.settled.join(" "),
      shown: [...s.settled, ...rest].join(" "),
      sure: [...s.settled, ...rest.slice(0, -1)].join(" "),
    };
  }

  /** The piece read whole (it ended): early readings start over with the next. */
  ended(piece: number): void {
    if (this.s?.piece === piece) this.s = null;
  }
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
    return this.piece.length >= RATE
      ? { start: this.pieceStart, sound: Float32Array.from(this.piece) }
      : undefined;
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
    if (this.quietFor >= this.options.pause && seconds >= this.options.least)
      this.cut(this.piece.length);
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

/** A number, or a word a number may go on after ("thirty… three", "twelve and… thirteen", "two to… four"). */
const GROWS =
  /^(\d[\d:.,-]*|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|and|to|through)$/i;
/** A range or list going on ("verse two to… verse four"). */
const GOES_ON = /^(and|to|through)$/i;
const bare = (word: string) => word.replace(/[^\p{L}\p{N}:.-]/gu, "");

/**
 * Of a sentence still being said (a streaming model's), what a suggestion may
 * be made from: all but its last word, which may yet grow; when that is a
 * number, the numbers before it too ("Matthew six thirty" is not yet 6:30);
 * and a range under way ("verse two to").
 */
export function heldBack(text: string): string {
  const words = text.split(" ");
  const last = words.pop() ?? "";
  const number = () => words.length > 0 && GROWS.test(bare(words[words.length - 1]!));
  if (GROWS.test(bare(last))) while (number()) words.pop();
  if (words.length && GOES_ON.test(bare(words[words.length - 1]!))) {
    words.pop();
    while (number()) words.pop();
  }
  return words.join(" ");
}
