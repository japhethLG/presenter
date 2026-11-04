import type { RemoteClient } from "./client.ts";

export const ICON = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;

export type Run = (c: Parameters<RemoteClient["command"]>[0]) => void;
