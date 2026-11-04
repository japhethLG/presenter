// Slide transitions, modelled on EasyWorship's (docs/formats.md, "Transitions"):
// the same kinds, UIDs and direction values its shader headers declare, so a
// slide's TransitionIn properties can be imported without remapping. The
// effects themselves are this app's own.

export type TransitionKind =
  | "none"
  | "blend"
  | "push"
  | "cover"
  | "reveal"
  | "wipe"
  | "iris"
  | "drop"
  | "cube"
  | "hextile"
  | "pageflip";

export interface Transition {
  kind: TransitionKind;
  /** One of the kind's directions, or "" for kinds without one. */
  direction: string;
  durationMs: number;
}

const FOUR = ["left", "right", "down", "up"];
const EIGHT = [...FOUR, "left-down", "left-up", "right-down", "right-up"];

export const TRANSITIONS: Record<
  TransitionKind,
  { uid: string; title: string; directions: string[] }
> = {
  none: { uid: "", title: "None", directions: [] },
  blend: { uid: "sdDXBlend", title: "Blend", directions: [] },
  push: { uid: "sdDXPush", title: "Push", directions: FOUR },
  cover: { uid: "sdDXCover", title: "Cover", directions: EIGHT },
  reveal: { uid: "sdDXReveal", title: "Reveal", directions: EIGHT },
  wipe: { uid: "sdDXWipe", title: "Wipe", directions: EIGHT },
  iris: { uid: "sdDXIris", title: "Iris", directions: ["out", "in"] },
  drop: { uid: "sdDXDrop", title: "Drop", directions: [] },
  cube: { uid: "sdCube", title: "Cube", directions: FOUR },
  hextile: { uid: "sdHexTile", title: "Hex Tile", directions: [] },
  pageflip: { uid: "sdPageFlip", title: "Page Flip", directions: ["left", "right"] },
};

export const DEFAULT_TRANSITION: Transition = { kind: "blend", direction: "", durationMs: 500 };

/**
 * From a slide's TransitionIn properties as EasyWorship stores them
 * (`UID`, `Duration` in ms, `Value-Direction` as an index into the directions).
 * Unknown UIDs fall back to Blend.
 */
export function transitionFromEw(props: Record<string, string>): Transition {
  const kind =
    (Object.keys(TRANSITIONS) as TransitionKind[]).find(
      (k) => TRANSITIONS[k].uid && TRANSITIONS[k].uid === props.UID,
    ) ?? "blend";
  const directions = TRANSITIONS[kind].directions;
  return {
    kind,
    direction: directions[Number(props["Value-Direction"] ?? 0)] ?? directions[0] ?? "",
    durationMs: Number(props.Duration ?? DEFAULT_TRANSITION.durationMs),
  };
}

/** Unit vector a direction moves content towards ("left" → x −1). Screen y grows downwards. */
export function directionVector(direction: string): { x: number; y: number } {
  return {
    x: direction.includes("left") ? -1 : direction.includes("right") ? 1 : 0,
    y: direction.includes("up") ? -1 : direction.includes("down") ? 1 : 0,
  };
}
