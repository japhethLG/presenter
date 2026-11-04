// Sound files for the listening tools (tools/dev/listen.mjs, tools/dev/listen-key.mjs):
// any recording macOS's afconvert reads, as 16 kHz mono samples, and back.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RATE } from "../../packages/listen/src/speech.ts";

/** 16 kHz mono samples of any recording afconvert reads. */
export function sound(file) {
  const dir = mkdtempSync(join(tmpdir(), "presenter-listen-"));
  try {
    execFileSync("afconvert", [
      "-f",
      "WAVE",
      "-d",
      `LEI16@${RATE}`,
      "-c",
      "1",
      file,
      join(dir, "x.wav"),
    ]);
    const b = readFileSync(join(dir, "x.wav"));
    let o = 12;
    while (o < b.length) {
      const id = b.toString("ascii", o, o + 4);
      const n = b.readUInt32LE(o + 4);
      if (id === "data") {
        const s = new Float32Array(Math.floor(n / 2));
        for (let i = 0; i < s.length; i++) s[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
        return s;
      }
      o += 8 + n + (n & 1);
    }
    throw new Error("no sound in it");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Samples as a 16-bit WAV file. */
export function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++)
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), 44 + i * 2);
  return b;
}
