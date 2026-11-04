// Presenter Companion on this computer: what edits a kind of file here, and what draws a deck's
// slides.
import { useEffect, useState } from "react";
import { companionStatus, type CompanionStatus } from "../../shared/platform/companion.ts";
import type { OfficeApps } from "../library/types.ts";

export function useCompanion() {
  /** The companion here, as it last said (looked for again when this window is focused): what edits and draws files. */
  const [companion, setCompanion] = useState<CompanionStatus | null>(null);
  useEffect(() => {
    const look = () => void companionStatus(800).then(setCompanion);
    look();
    addEventListener("focus", look);
    return () => removeEventListener("focus", look);
  }, []);
  const officeApps: OfficeApps = {
    editor: (kind) =>
      companion?.editing?.[kind] ? (kind === "docx" ? "Word" : "PowerPoint") : "LibreOffice",
    drawer: companion?.pictures ? "PowerPoint" : "LibreOffice",
  };
  return { officeApps, setCompanion };
}
