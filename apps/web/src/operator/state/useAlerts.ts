// The alerts on the output (a message, a nursery call), their drafts, and the stage display's
// message and timer.
import { useState } from "react";

export function useAlerts() {
  // alerts on the output, and a message for the stage display
  const [alerts, setAlerts] = useState<{ message?: string; nursery?: string }>({});
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [drafts, setDrafts] = useState({ message: "", nursery: "", stage: "", timer: "" });
  const [stageMessage, setStageMessage] = useState("");
  const [timerEndsAt, setTimerEndsAt] = useState<number | undefined>();
  return {
    alerts,
    setAlerts,
    alertsOpen,
    setAlertsOpen,
    drafts,
    setDrafts,
    stageMessage,
    setStageMessage,
    timerEndsAt,
    setTimerEndsAt,
  };
}
