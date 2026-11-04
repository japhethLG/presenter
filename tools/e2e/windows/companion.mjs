// Presenter Companion on Windows, packaged, with real PowerPoint and Word: through its WebSocket as the
// website talks to it. Run inside Windows by tools/e2e/windows/run.sh (Electron as Node), with the
// companion's .exe as its argument; files from the repository (fixtures made by run.sh).
import { spawn, execFileSync } from "node:child_process";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const [exe] = process.argv.slice(2);
const PORT = 47391,
  ORIGIN = "app://presenter";
/** The fixtures and the pictures it saves: .cache/win in the repository. */
const here = fileURLToPath(new URL("../../../.cache/win/", import.meta.url));
const t0 = Date.now();
const t = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const fail = (m) => {
  console.log("FAIL", m);
  cleanup();
  process.exit(1);
};
const profile = mkdtempSync(`${tmpdir()}/pc-`);
const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_COMPANION_PORT: String(PORT),
  PRESENTER_COMPANION_USER_DATA: profile,
};
delete env.ELECTRON_RUN_AS_NODE;
const companion = spawn(exe, [], { env, stdio: "ignore" });
const cleanup = () => {
  try {
    companion.kill();
  } catch {}
};
const status = async () => {
  try {
    return await (
      await fetch(`http://127.0.0.1:${PORT}/status`, { headers: { Origin: ORIGIN } })
    ).json();
  } catch {
    return null;
  }
};
let s = await status();
for (let i = 0; i < 100 && !s; i++) {
  await new Promise((r) => setTimeout(r, 200));
  s = await status();
}
if (!s) fail("the companion doesn't answer");
for (let i = 0; i < 30 && !s.editing?.pptx; i++) {
  await new Promise((r) => setTimeout(r, 500));
  s = await status();
}
console.log(t(), "status", JSON.stringify(s));
if (!s.slideshows || !s.pictures || !s.editing.pptx || !s.editing.docx)
  fail("it should play slideshows, draw and edit here");

// a WebSocket client, by hand (with the Origin a page sends)
const ws = await new Promise((resolve, reject) => {
  const req = request({
    host: "127.0.0.1",
    port: PORT,
    path: "/ws",
    headers: {
      Origin: ORIGIN,
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
    },
  });
  req.on("upgrade", (_res, socket) => resolve(socket));
  req.on("error", reject);
  req.end();
});
const send = (opcode, payload) => {
  const mask = randomBytes(4);
  const n = payload.length;
  const head =
    n < 126
      ? Buffer.from([0x80 | opcode, 0x80 | n])
      : n < 65536
        ? Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 255])
        : (() => {
            const b = Buffer.alloc(10);
            b[0] = 0x80 | opcode;
            b[1] = 0x80 | 127;
            b.writeBigUInt64BE(BigInt(n), 2);
            return b;
          })();
  const body = Buffer.from(payload);
  for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
  ws.write(Buffer.concat([head, mask, body]));
};
const replies = new Map(),
  events = [];
let pictures = 0,
  lastPicture = null,
  pendingFile = null,
  pendingEvent = null;
let buf = Buffer.alloc(0);
ws.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  for (;;) {
    if (buf.length < 2) return;
    let len = buf[1] & 0x7f,
      at = 2;
    if (len === 126) {
      if (buf.length < 4) return;
      len = buf.readUInt16BE(2);
      at = 4;
    } else if (len === 127) {
      if (buf.length < 10) return;
      len = Number(buf.readBigUInt64BE(2));
      at = 10;
    }
    if (buf.length < at + len) return;
    const op = buf[0] & 0x0f,
      data = buf.subarray(at, at + len);
    buf = buf.subarray(at + len);
    if (op === 1) {
      const m = JSON.parse(data.toString());
      if (m.event) {
        if (m.file !== undefined) pendingEvent = { ...m, files: m.pdf !== undefined ? 2 : 1 };
        else events.push(m);
        continue;
      }
      if (m.file !== undefined) {
        pendingFile = m;
        continue;
      }
      replies.get(m.id)?.(m);
    } else if (op === 2) {
      if (data[0] === 1) {
        pictures++;
        lastPicture = Buffer.from(data.subarray(1));
      } else if (data[0] === 2 && pendingFile) {
        const m = pendingFile;
        pendingFile = null;
        replies.get(m.id)?.({ ...m, bytes: Buffer.from(data.subarray(1)) });
      } else if ((data[0] === 3 || data[0] === 4) && pendingEvent) {
        pendingEvent[data[0] === 3 ? "fileBytes" : "pdfBytes"] = Buffer.from(data.subarray(1));
        if (--pendingEvent.files === 0) {
          events.push(pendingEvent);
          pendingEvent = null;
        }
      }
    }
  }
});
let next = 0;
const cmd = (m, bytes) =>
  new Promise((resolve) => {
    const id = ++next;
    replies.set(id, resolve);
    send(1, Buffer.from(JSON.stringify({ ...m, id })));
    if (bytes) send(2, bytes);
  });
const ok = async (m, bytes) => {
  const r = await cmd(m, bytes);
  if (!r.ok) fail(`${m.cmd}: ${r.error}`);
  return r;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- a slideshow, unseen, its pictures to this page
const {
  result: { doc },
} = await ok({ cmd: "open", name: "Animated.pptx" }, readFileSync(`${here}fixtures/Animated.pptx`));
console.log(t(), "open", doc);
const pdf = await ok({ cmd: "pdf", doc });
console.log(t(), "pdf", pdf.bytes?.length, pdf.bytes?.subarray(0, 5).toString());
const shown = await ok({ cmd: "show", doc, from: 1 });
console.log(t(), "show", JSON.stringify(shown.result));
if (!shown.result.seek) fail("Windows should go to a slide in the same show");
for (let i = 0; i < 40 && !pictures; i++) await wait(250);
console.log(t(), "pictures so far", pictures);
writeFileSync(`${here}out/pkg-1.jpg`, lastPicture);
// its first slide's three clicks, then the next slide
const steps = [];
// a click at an operator's pace: one while an animation still plays only finishes it (as in PowerPoint)
for (let i = 0; i < 4; i++) {
  steps.push((await ok({ cmd: "step", doc, action: "next" })).result);
  await wait(1500);
}
console.log(t(), "steps", JSON.stringify(steps));
if (steps.map((r) => r.slide).join() !== "1,1,1,2")
  fail(`three clicks on the first slide, then the second: ${steps.map((r) => r.slide)}`);
await wait(1500);
writeFileSync(`${here}out/pkg-2.jpg`, lastPicture);
const before = pictures;
const third = (await ok({ cmd: "show", doc, from: 3 })).result;
console.log(t(), "show from 3 (the same show)", JSON.stringify(third));
if (third.slide !== 3) fail("going to slide 3");
await wait(1500);
writeFileSync(`${here}out/pkg-3.jpg`, lastPicture);
console.log(t(), "pictures after going to 3:", pictures - before);
if (pictures - before < 1) fail("no pictures after going to a slide");
await ok({ cmd: "close", doc });
console.log(t(), "closed; pictures in all", pictures);

// ---- a Word document edited in Word: a save there comes back, with its PDF
const sermon = readFileSync(`${here}fixtures/Sermon.docx`);
const {
  result: { doc: edit },
} = await ok({ cmd: "edit", name: "Sermon Notes.docx", pdf: true }, sermon);
console.log(t(), "editing", edit);
await wait(3000);
// the user's save, in Word
execFileSync("powershell", [
  "-NoProfile",
  "-Command",
  `$w = [Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application'); foreach ($d in $w.Documents) { if ($d.FullName -like '*Presenter Companion*Edit*Sermon Notes.docx') { $d.Content.InsertBefore('EDITED IN WORD '); $d.Save() } }`,
]);
for (let i = 0; i < 60 && !events.some((e) => e.event === "saved"); i++) await wait(250);
const saved = events.find((e) => e.event === "saved");
if (!saved) fail("no save came back");
if (!saved.pdfBytes?.subarray(0, 5).toString().startsWith("%PDF")) fail("its PDF with it");
console.log(
  t(),
  "saved:",
  saved.fileBytes.length,
  "bytes, PDF",
  saved.pdfBytes?.length,
  saved.pdfBytes?.subarray(0, 5).toString(),
);
writeFileSync(`${here}out/edited.docx`, saved.fileBytes);
await ok({ cmd: "done", doc: edit });
for (let i = 0; i < 40 && !events.some((e) => e.event === "closed"); i++) await wait(250);
// closed in Word (it was saved: no question), its folder gone
await wait(3000);
const still = execFileSync("powershell", [
  "-NoProfile",
  "-Command",
  `try { $w = [Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application'); @($w.Documents | ? { $_.FullName -like '*Sermon Notes.docx' }).Count } catch { 0 }`,
])
  .toString()
  .trim();
if (still !== "0") fail("still open in Word after Done");
console.log(t(), "closed in Word");
cleanup();
console.log(t(), "PASS");
process.exit(0);
