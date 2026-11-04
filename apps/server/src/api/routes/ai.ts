import {
  checkedPlan,
  type DocumentBlock,
  type Plan,
  SLIDES_SCHEMA,
  SLIDES_SYSTEM,
  slidesPrompt,
} from "../../ai/slides.ts";
import { checkedTemplate, TEMPLATE_SCHEMA, TEMPLATE_SYSTEM } from "../../ai/template.ts";
import { HttpError, readJson, sendJson } from "../../http.ts";
import type { ApiContext, Handler, SignedInUser } from "../context.ts";

/** Uses of the AI an account has a day: a document's outline and a few rounds of feedback, for a couple of services. */
const AI_DAILY = 60;
/** The longest document, in characters. */
const SERMON_MAX = 60_000;

/** Counts a use of the AI against the account's daily limit. */
function countAiUse(ctx: ApiContext, user: SignedInUser) {
  const today = new Date().toISOString().slice(0, 10);
  const use = ctx.aiUse.get(user.id);
  const count = use?.day === today ? use.count : 0;
  if (count >= AI_DAILY) {
    throw new HttpError(
      429,
      `the AI has been asked ${AI_DAILY} times for this account today; try again tomorrow`,
    );
  }
  ctx.aiUse.set(user.id, { day: today, count: count + 1 });
}

interface SlidesRequest {
  blocks?: { id?: unknown; text?: unknown; kind?: unknown }[];
  songs?: { id?: unknown; title?: unknown; tags?: unknown; first?: unknown }[];
  previous?: unknown;
  feedback?: unknown;
}

/**
 * Slides, Bible passages and songs for a document (ai/slides.ts). With `previous` (an answer,
 * checked again here) and `feedback`, it revises that answer.
 */
export const aiSlides: Handler = async (ctx, { req, res }, user) => {
  const ai = ctx.ai;
  if (!ai) throw new HttpError(503, "AI isn't set up on this server");
  const { blocks, songs = [], previous, feedback } = await readJson<SlidesRequest>(req);
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > 5000) {
    throw new HttpError(400, "blocks: expected the document's numbered blocks");
  }
  if (!Array.isArray(songs) || songs.length > 5000)
    throw new HttpError(400, "songs: expected a list");
  if (
    previous !== undefined &&
    (typeof feedback !== "string" || !feedback.trim() || feedback.length > 4000)
  ) {
    throw new HttpError(400, "feedback: expected what to change, with the previous answer");
  }
  const doc: DocumentBlock[] = blocks.map((b) => ({
    id: Number(b?.id),
    text: String(b?.text ?? "")
      .replace(/\s+/g, " ")
      .trim(),
    kind: b?.kind === "heading" || b?.kind === "bold" ? b.kind : "text",
  }));
  if (doc.some((b, i) => b.id !== i + 1)) {
    throw new HttpError(400, "blocks: expected them numbered from 1, in order");
  }
  if (doc.reduce((n, b) => n + b.text.length, 0) > SERMON_MAX) {
    throw new HttpError(
      413,
      `the document is too long (over ${SERMON_MAX.toLocaleString("en")} characters)`,
    );
  }
  countAiUse(ctx, user);
  const library = songs
    .filter((s) => s && typeof s.id === "string")
    .map((s) => ({
      id: s.id as string,
      title: String(s.title ?? "").slice(0, 120),
      tags: String(s.tags ?? "").slice(0, 80),
      first: String(s.first ?? "").slice(0, 80),
    }));
  // What the browser sends back is checked like a fresh answer; only what Claude may give goes back to it.
  const before =
    previous === undefined
      ? undefined
      : withoutUnplaced(checkedPlan(previous, doc.length, library));
  const output = await ai({
    system: SLIDES_SYSTEM,
    prompt: slidesPrompt({
      blocks: doc,
      songs: library,
      previous: before,
      feedback: typeof feedback === "string" ? feedback.trim() : undefined,
    }),
    schema: SLIDES_SCHEMA,
  });
  sendJson(res, 200, checkedPlan(output, doc.length, library));
};

const withoutUnplaced = ({ unplaced, ...rest }: Plan): Omit<Plan, "unplaced"> => rest;

/** A slide template's look from what the church describes (ai/template.ts). */
export const aiTemplate: Handler = async (ctx, { req, res }, user) => {
  const ai = ctx.ai;
  if (!ai) throw new HttpError(503, "AI isn't set up on this server");
  const { description } = await readJson(req);
  if (typeof description !== "string" || !description.trim()) {
    throw new HttpError(400, "description: expected what the look should be");
  }
  if (description.length > 1000) {
    throw new HttpError(413, "the description is too long (over 1,000 characters)");
  }
  countAiUse(ctx, user);
  const output = await ai({
    system: TEMPLATE_SYSTEM,
    prompt: `<description>\n${description.trim()}\n</description>`,
    schema: TEMPLATE_SCHEMA,
  });
  sendJson(res, 200, checkedTemplate(output));
};
