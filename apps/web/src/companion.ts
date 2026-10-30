// The companion: the desktop app running on this computer for the website
// (apps/desktop/companion.js), which reaches what a web page can't (PowerPoint,
// Word). It answers on 127.0.0.1, to this site's pages only; Chrome asks the
// user once before a website may reach it. In the desktop app it is the app
// itself, on the port its bridge says.
import { desktop } from "./platform.ts";

/** Where it listens (apps/desktop/companion.js COMPANION_PORT). */
const COMPANION_PORT = 47320;

export interface CompanionStatus {
  app: string;
  version: string;
  platform: string;
  arch: string;
  office: { powerpoint: boolean; word: boolean };
  /** It can play PowerPoint's slideshows into the output (0.4 and later, on a Mac for now). */
  slideshows?: boolean;
}

async function base() {
  // another port (the tests, a developer's second copy): localStorage presenter.companionPort
  const other = Number(localStorage.getItem("presenter.companionPort")) || undefined;
  return `http://127.0.0.1:${other ?? (await desktop?.companion?.port()) ?? COMPANION_PORT}`;
}

/** Its WebSocket, for commands and a slideshow's pictures (output/PowerPointShow.ts). */
export async function companionSocket(): Promise<string> {
  return `${(await base()).replace(/^http/, "ws")}/ws`;
}

/** What it says of itself; null when it doesn't answer (not installed, not running, or this browser not allowed to ask). */
export async function companionStatus(timeoutMs = 1500): Promise<CompanionStatus | null> {
  try {
    const res = await fetch(`${await base()}/status`, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? ((await res.json()) as CompanionStatus) : null;
  } catch {
    return null;
  }
}

/** Starts it by its link (presenter://companion; the browser asks once), and waits for it to answer: its status, or null. */
export async function startCompanion(waitMs = 15_000): Promise<CompanionStatus | null> {
  const link = document.createElement("a");
  link.href = "presenter://companion";
  link.click();
  for (const end = Date.now() + waitMs; Date.now() < end; await new Promise((r) => setTimeout(r, 1000))) {
    const s = await companionStatus();
    if (s) return s;
  }
  return null;
}

/** The downloads the site has (tools/deploy.sh writes download/latest.json): file names under download/. */
export interface CompanionDownloads {
  version: string;
  mac?: string;
  macIntel?: string;
  windows?: string;
}
export async function companionDownloads(): Promise<CompanionDownloads | null> {
  try {
    const res = await fetch("download/latest.json", { cache: "no-store" });
    return res.ok ? ((await res.json()) as CompanionDownloads) : null;
  } catch {
    return null;
  }
}

/** This computer's system, to offer its download first: a browser can't tell an Intel Mac from one with Apple's chip. */
export function thisSystem(): "mac" | "windows" | "other" {
  const p = ((navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform).toLowerCase();
  return p.includes("mac") ? "mac" : p.includes("win") ? "windows" : "other";
}
