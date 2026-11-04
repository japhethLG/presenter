// The status line (the toast at the bottom of the window), which every part of it reports to.
import { useState } from "react";
import type { Tone } from "../../shared/ui/index.ts";

export function useStatus() {
  const [toast, setToast] = useState<{ text: string; tone: Tone }>({ text: "", tone: "info" });
  const setStatus = (text: string, tone: Tone = "info") => setToast({ text, tone });
  return { toast, setToast, setStatus };
}

export type SetStatus = ReturnType<typeof useStatus>["setStatus"];
