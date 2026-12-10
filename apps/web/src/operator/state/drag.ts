import type { NewScheduleItem } from "@presenter/core";

// What can be dragged onto the schedule: one of its own items (to reorder),
// a library item (to add), or a theme (to apply to the item it is dropped on).
export type Dragged =
  | { kind: "schedule"; id: string }
  | { kind: "new"; item: NewScheduleItem }
  | { kind: "theme"; id: string };

const TYPE = "application/x-presenter";

export function startDrag(e: React.DragEvent, what: Dragged) {
  e.dataTransfer.setData(TYPE, JSON.stringify(what));
  e.dataTransfer.effectAllowed = what.kind === "schedule" ? "move" : "copy";
}

export function dragged(e: React.DragEvent): Dragged | undefined {
  const raw = e.dataTransfer.getData(TYPE);
  return raw ? (JSON.parse(raw) as Dragged) : undefined;
}

/** Drop targets accept only our own drags (not files or text from elsewhere). */
export const accepts = (e: React.DragEvent) => e.dataTransfer.types.includes(TYPE);
