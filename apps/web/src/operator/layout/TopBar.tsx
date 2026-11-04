// The top bar: the main menu, the output windows, alerts, the phone remote.
import { useRef } from "react";
import {
  Mic,
  BookOpenText,
  CalendarRange,
  Sparkles,
  Download,
  FileDown,
  FilePlus,
  FileUp,
  FolderOpen,
  FolderInput,
  Keyboard,
  Megaphone,
  Laptop,
  Menu as MenuIcon,
  Monitor,
  MonitorUp,
  Settings as SettingsIcon,
  Smartphone,
} from "lucide-react";
import { RemotePanel } from "../remote/RemotePanel.tsx";
import type { RemoteHost } from "../remote/useRemoteHost.ts";
import { openLink } from "../../shared/platform/platform.ts";
import { SyncButton } from "../settings/Account.tsx";
import { account, isDesktop, plannerUrl, songsPageUrl } from "../../shared/data/sync.ts";
import { ICON, IconButton, Menu, Popover, type MenuEntry } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";
import type { Listening } from "../listening/useListening.ts";
import { UpdateButton } from "./UpdateButton.tsx";
import { AlertsForm } from "../alerts/AlertsForm.tsx";

export function TopBar({
  listening,
  remoteHost,
  onImport,
  onImportFolder,
  onOpenSchedule,
  onSchedules,
}: {
  listening: Listening;
  remoteHost: RemoteHost;
  onImport(): void;
  onImportFolder(): void;
  onOpenSchedule(): void;
  onSchedules(): void;
}) {
  const op = useOperatorContext();
  const alertsButton = useRef<HTMLButtonElement>(null);
  const remoteButton = useRef<HTMLButtonElement>(null);
  const alertsOn = Boolean(
    op.alerts.message || op.alerts.nursery || op.stageMessage || op.timerEndsAt,
  );
  return (
    <header className="topbar" data-testid="topbar">
      <Menu
        label="Main menu"
        trigger={<MenuIcon {...ICON} aria-hidden />}
        entries={[
          {
            label: "Import files…",
            icon: Download,
            hint: ".pptx .docx .pdf .ewpck",
            onSelect: onImport,
          },
          { label: "Import profile folder…", icon: FolderInput, onSelect: onImportFolder },
          "separator",
          { label: "New schedule", icon: FilePlus, onSelect: op.newSchedule },
          { label: "Saved schedules…", icon: FolderOpen, onSelect: onSchedules },
          {
            label: "Import schedule file…",
            icon: FileUp,
            hint: ".json .ewsx",
            onSelect: onOpenSchedule,
          },
          {
            label: "Export schedule file…",
            icon: FileDown,
            disabled: op.schedule.items.length === 0,
            onSelect: op.downloadSchedule,
          },
          "separator",
          ...(op.planner
            ? []
            : ([
                {
                  label: op.openWindows.output ? "Close output window" : "Open output window",
                  icon: Monitor,
                  onSelect: () => op.toggleWindow("output"),
                },
                {
                  label: op.openWindows.stage ? "Close stage display" : "Open stage display",
                  icon: MonitorUp,
                  onSelect: () => op.toggleWindow("stage"),
                },
                // the desktop app's own pages can't open in a browser: the planner is the server's
                {
                  label: "Open the planner",
                  icon: CalendarRange,
                  hint: isDesktop && !account() ? "sign in first" : "for pastors",
                  disabled: isDesktop && !account(),
                  onSelect: () => openLink(plannerUrl()),
                },
                {
                  label: "Open the songs page",
                  icon: BookOpenText,
                  hint: isDesktop && !account() ? "sign in first" : "for the choir",
                  disabled: isDesktop && !account(),
                  onSelect: () => openLink(songsPageUrl()),
                },
                "separator",
              ] satisfies MenuEntry[])),
          {
            label: "Slides and verses from a document…",
            icon: Sparkles,
            hint: "AI",
            onSelect: () => op.setAiDocument({}),
          },
          { label: "Settings…", icon: SettingsIcon, onSelect: () => op.setSettingsOpen(true) },
          // the planner has no Live: no shortcuts, and PowerPoint and Word are the operator's computer's
          ...(op.planner
            ? []
            : ([
                {
                  label: "Companion app…",
                  icon: Laptop,
                  hint: "PowerPoint, Word",
                  onSelect: () => op.setSettingsOpen("companion"),
                },
                {
                  label: "Keyboard shortcuts",
                  icon: Keyboard,
                  hint: "?",
                  onSelect: () => op.setHelpOpen(true),
                },
              ] satisfies MenuEntry[])),
        ]}
      />
      <span className="wordmark">Presenter</span>
      {op.planner && <span className="mode-label">Planner</span>}
      <span className="spacer" />
      {!op.planner && (
        <>
          <button
            type="button"
            className="bar-btn"
            aria-label={op.openWindows.output ? "Close output" : "Open output"}
            data-open={op.openWindows.output || undefined}
            title={
              op.openWindows.output
                ? "Close the output window (what is live stays live)"
                : "Open the output window (the audience screen)"
            }
            disabled={!op.presenting}
            onClick={() => op.toggleWindow("output")}
          >
            <Monitor {...ICON} aria-hidden /> Output <StatusDot on={op.openWindows.output} />
          </button>
          <button
            type="button"
            className="bar-btn"
            aria-label={op.openWindows.stage ? "Close stage display" : "Open stage display"}
            data-open={op.openWindows.stage || undefined}
            title={
              op.openWindows.stage
                ? "Close the stage display"
                : "Open the stage display (for the band and speaker)"
            }
            disabled={!op.presenting}
            onClick={() => op.toggleWindow("stage")}
          >
            <MonitorUp {...ICON} aria-hidden /> Stage <StatusDot on={op.openWindows.stage} />
          </button>
          <button
            type="button"
            className="bar-btn"
            aria-label={listening.state === "off" ? "Listen for verses" : "Stop listening"}
            aria-pressed={listening.state !== "off"}
            data-open={listening.state === "listening" || undefined}
            // the speech models run in Presenter Companion: without it, no listening, and the button says why
            disabled={listening.state === "off" && Boolean(listening.unavailable)}
            title={
              listening.state === "off"
                ? (listening.unavailable ?? "Listen to the preacher and suggest the verses heard")
                : "Stop listening"
            }
            onClick={() => (listening.state === "off" ? listening.start() : listening.stop())}
          >
            <Mic {...ICON} aria-hidden /> Listen <StatusDot on={listening.state === "listening"} />
          </button>
          <button
            type="button"
            ref={remoteButton}
            className="bar-btn"
            aria-label="Remote"
            aria-expanded={op.remoteOpen}
            onClick={() => op.setRemoteOpen((o) => !o)}
          >
            <Smartphone {...ICON} aria-hidden /> Remote{" "}
            <StatusDot on={remoteHost.status.phase === "ready"} />
          </button>
        </>
      )}
      <UpdateButton live={Boolean(op.live)} />
      <span className="topbar-sep" />
      <SyncButton onAccountSettings={() => op.setSettingsOpen("account")} />
      {!op.planner && (
        <button
          type="button"
          ref={alertsButton}
          className={`bar-btn ${alertsOn ? "attention" : ""}`}
          aria-label="Alerts"
          aria-expanded={op.alertsOpen}
          onClick={() => op.setAlertsOpen((o) => !o)}
        >
          <Megaphone {...ICON} aria-hidden /> Alerts {alertsOn && <span className="badge">On</span>}
        </button>
      )}
      {!op.planner && (
        <IconButton
          icon={Keyboard}
          label="Keyboard shortcuts"
          onClick={() => op.setHelpOpen((o) => !o)}
        />
      )}
      <IconButton icon={SettingsIcon} label="Settings" onClick={() => op.setSettingsOpen(true)} />

      <Popover
        label="Alerts"
        open={op.alertsOpen}
        onClose={() => op.setAlertsOpen(false)}
        anchor={alertsButton}
      >
        <AlertsForm />
      </Popover>
      {!op.planner && (
        <Popover
          label="Remote"
          open={op.remoteOpen}
          onClose={() => op.setRemoteOpen(false)}
          anchor={remoteButton}
        >
          <RemotePanel host={remoteHost} presenting={op.presenting} />
        </Popover>
      )}
    </header>
  );
}

const StatusDot = ({ on }: { on: boolean }) => <span className={`status-dot ${on ? "on" : ""}`} />;
