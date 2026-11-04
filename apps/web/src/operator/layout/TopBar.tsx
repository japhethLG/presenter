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
import {
  Button,
  cn,
  ICON,
  IconButton,
  Menu,
  Popover,
  Spacer,
  type MenuEntry,
} from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";
import type { Listening } from "../listening/useListening.ts";
import { UpdateButton } from "./UpdateButton.tsx";
import { AlertsForm } from "../alerts/AlertsForm.tsx";
import { BAR_BUTTON } from "./barButton.ts";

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
    <header
      className="h-11 flex-none flex items-center gap-1 px-2 bg-surface-1 border-b border-b-surface-0"
      data-testid="topbar"
    >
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
      <span data-slot="wordmark" className="font-semibold text-md tracking-[-0.005em] ml-1">
        Presenter
      </span>
      {op.planner && (
        <span className="text-xs font-semibold tracking-[0.06em] uppercase text-accent py-0.5 px-1.5 rounded-[3px] bg-accent-soft">
          Planner
        </span>
      )}
      <Spacer />
      {!op.planner && (
        <>
          <Button
            type="button"
            variant="ghost"
            className={BAR_BUTTON}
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
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={BAR_BUTTON}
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
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={BAR_BUTTON}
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
          </Button>
          <Button
            type="button"
            ref={remoteButton}
            variant="ghost"
            className={BAR_BUTTON}
            aria-label="Remote"
            aria-expanded={op.remoteOpen}
            onClick={() => op.setRemoteOpen((o) => !o)}
          >
            <Smartphone {...ICON} aria-hidden /> Remote{" "}
            <StatusDot on={remoteHost.status.phase === "ready"} />
          </Button>
        </>
      )}
      <UpdateButton live={Boolean(op.live)} />
      <span className="w-px h-5 bg-line-strong mx-1.5" />
      <SyncButton onAccountSettings={() => op.setSettingsOpen("account")} />
      {!op.planner && (
        <Button
          type="button"
          ref={alertsButton}
          variant="ghost"
          // something shown: in the warning colour, open or not (lighter under the pointer)
          className={cn(
            BAR_BUTTON,
            alertsOn && "text-warn aria-expanded:text-warn aria-expanded:enabled:hover:text-fg",
          )}
          aria-label="Alerts"
          aria-expanded={op.alertsOpen}
          onClick={() => op.setAlertsOpen((o) => !o)}
        >
          <Megaphone {...ICON} aria-hidden /> Alerts {alertsOn && <span className={BADGE}>On</span>}
        </Button>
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
          // wider than the other popovers, for the pairing code and the phones
          className="w-[min(440px,calc(100vw_-_32px))]"
        >
          <RemotePanel host={remoteHost} presenting={op.presenting} />
        </Popover>
      )}
    </header>
  );
}

/** "On", by Alerts while something is shown. */
const BADGE =
  "text-xs font-semibold py-px px-1.5 rounded-[10px] bg-[color-mix(in_srgb,var(--warn)_16%,transparent)] text-warn";

/** A window open, listening, the remote ready: green, with a soft ring. */
const StatusDot = ({ on }: { on: boolean }) => (
  <span
    className={cn(
      "w-1.5 h-1.5 rounded-[50%]",
      on
        ? "bg-ok [box-shadow:0_0_0_2px_rgb(52_195_122/0.18)]"
        : "bg-surface-4 [box-shadow:inset_0_0_0_1px_var(--dot-ring)]",
    )}
  />
);
