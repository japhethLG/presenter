import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Laptop,
  Layers,
  Mic,
  Monitor,
  RefreshCw,
  Star,
  SunMoon,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  placeWindow,
  screenKey,
  screenName,
  type LiveTabGrouping,
  type ScreenInfo,
  type WindowKind,
} from "@presenter/core";
import { desktop } from "../../shared/platform/platform.ts";
import { canPlace, getScreens, type Screens } from "../../shared/platform/screens.ts";
import { device, saveDevice, type DeviceSettings } from "../../shared/data/store.ts";
import { type Autopilot, autopilotOf } from "../listening/autopilot.ts";
import { applyAppearance } from "../state/appearance.ts";
import { AccountSettings } from "./Account.tsx";
import { CompanionSettings } from "./Companion.tsx";
import { MediaPicker } from "../documents/MediaPicker.tsx";
import {
  Button,
  Checkbox,
  Dialog,
  DialogHeader,
  DialogTitle,
  Eyebrow,
  ICON,
  IconButton,
  Input,
  Select,
  Spacer,
  TEXT,
  cn,
} from "../../shared/ui/index.ts";
import {
  CHECK,
  FIELD_LABEL,
  H3,
  ROW,
  SCOPE,
  SECTION,
  SEGMENT,
  SEGMENTED,
  WARN,
} from "./classes.ts";
import { canCheckForUpdates, UpdatesSettings } from "./Updates.tsx";
import { type Status, verdicts } from "../../listen/check.ts";
import { CHOICES, type ListenModel, modelBytes, partsOf } from "@presenter/listen";
import { companionStatus } from "../../shared/platform/companion.ts";
import { type Listening, listenChoice, measuredPace } from "../listening/useListening.ts";

export type SettingsSection =
  | "account"
  | "logo"
  | "live"
  | "bible"
  | "listening"
  | "appearance"
  | "screens"
  | "companion"
  | "updates";
const SECTIONS: { id: SettingsSection; label: string; icon: LucideIcon }[] = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "logo", label: "Logo", icon: Star },
  { id: "live", label: "Live's tabs", icon: Layers },
  { id: "bible", label: "Bible", icon: BookOpen },
  { id: "listening", label: "Listening", icon: Mic },
  { id: "appearance", label: "Appearance", icon: SunMoon },
  { id: "screens", label: "Screens", icon: Monitor },
  { id: "companion", label: "Companion app", icon: Laptop },
  // the desktop app's own (the web version updates itself)
  ...(canCheckForUpdates() ? [{ id: "updates" as const, label: "Updates", icon: RefreshCw }] : []),
];
/** The planner's: no Live, so no logo, Live's tabs, listening, screens or companion (those are the operator's computer's). */
const PLANNER_SECTIONS = new Set<SettingsSection>(["account", "bible", "appearance"]);
/** The section shown last, shown again next time. */
let lastSection: SettingsSection = "account";

/** The account (kept on the server), and this computer's own settings (never synced: every computer has its own screens). */
export function Settings({
  planner = false,
  section: asked,
  logo,
  media,
  onLogo,
  onUpload,
  liveTabs,
  onLiveTabs,
  listening,
  bibles,
  defaultBible,
  onDefaultBible,
  live = false,
  onClose,
}: {
  /** The planner page's: only the sections it has use for (PLANNER_SECTIONS). */
  planner?: boolean;
  section?: SettingsSection;
  /** The logo's media path, and the library's media to pick another from. */
  logo: string | undefined;
  media: string[];
  onLogo(path: string | undefined): void;
  onUpload(files: File[]): Promise<string[]>;
  /** How Live's tabs put songs and verses: together (Words) or apart. */
  liveTabs: LiveTabGrouping;
  onLiveTabs(grouping: LiveTabGrouping): void;
  /** Listening for verses, and the Bibles its suggestions can be in. */
  listening: Listening;
  bibles: { id: string; name: string }[];
  /** The account's default Bible (its abbreviation), and choosing another. */
  defaultBible: string | undefined;
  onDefaultBible(id: string): void;
  /** Something is on the output (a restart to update takes it off a moment). */
  live?: boolean;
  onClose(): void;
}) {
  const sections = planner ? SECTIONS.filter((s) => PLANNER_SECTIONS.has(s.id)) : SECTIONS;
  const has = (s: SettingsSection | undefined) =>
    s !== undefined && sections.some((x) => x.id === s);
  const [section, setSection] = useState<SettingsSection>(
    has(asked) ? asked! : has(lastSection) ? lastSection : "account",
  );
  const [d, setD] = useState(device);
  const change = (next: DeviceSettings) => {
    saveDevice(next);
    setD(next);
  };
  const show = (s: SettingsSection) => {
    lastSection = s;
    setSection(s);
  };
  // Escape closes it wherever the focus is (after a file dialog it is on the page, not in here)
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return (
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && onClose() }}
      className="w-[min(720px,94vw)] h-[min(560px,92vh)]"
      aria-label="Settings"
    >
      <DialogHeader>
        <DialogTitle>Settings</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
      </DialogHeader>
      <div className="flex-1 min-h-0 flex">
        <nav
          className="flex-none w-42 p-2 flex flex-col gap-0.5 border-r border-r-line"
          aria-label="Settings sections"
        >
          {sections.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant="ghost"
              className={NAV_ITEM}
              aria-current={section === id || undefined}
              onClick={() => show(id)}
            >
              <Icon {...ICON} aria-hidden /> {label}
            </Button>
          ))}
        </nav>
        <div className="flex-1 min-w-0 overflow-auto p-4 flex flex-col gap-4">
          {section === "account" && <AccountSettings />}
          {section === "logo" && (
            <section data-slot="settings-section" className={SECTION} aria-label="Logo">
              <h3 className={H3}>
                Logo <span className={SCOPE}>Every computer on the account</span>
              </h3>
              <p className={TEXT.muted}>
                What the Logo button (L) shows on the output in place of the slides: your church's
                logo, or a welcome picture.
              </p>
              <MediaPicker
                kind="image"
                value={logo ?? ""}
                media={media}
                label="a logo"
                onUpload={onUpload}
                onChange={onLogo}
                extra={
                  logo && (
                    <Button type="button" onClick={() => onLogo(undefined)}>
                      Remove
                    </Button>
                  )
                }
              />
            </section>
          )}
          {section === "live" && (
            <section data-slot="settings-section" className={SECTION} aria-label="Live's tabs">
              <h3 className={H3}>
                Live&apos;s tabs <span className={SCOPE}>Every computer on the account</span>
              </h3>
              <p className={TEXT.muted}>
                Each kind of thing that goes live has a tab in Live, which keeps what it showed last
                and where: a verse shown in the middle of the sermon leaves the sermon&apos;s slides
                where they were. Back (Backspace) returns to the tab on the output before; 1, 2, 3
                pick a tab.
              </p>
              <div className={SEGMENTED} role="radiogroup" aria-label="Songs and verses">
                {(
                  [
                    ["words", "Songs and verses together (Words)"],
                    ["apart", "Songs and verses apart (Songs, Bible)"],
                  ] as const
                ).map(([g, label]) => (
                  <Button
                    key={g}
                    type="button"
                    role="radio"
                    className={SEGMENT}
                    aria-checked={liveTabs === g}
                    onClick={() => onLiveTabs(g)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <p className={TEXT.muted}>
                Presentations (PowerPoint, PDFs and documents) and Media (pictures and videos) each
                have their own tab.
              </p>
            </section>
          )}
          {section === "appearance" && (
            <section data-slot="settings-section" className={SECTION} aria-label="Appearance">
              <h3 className={H3}>
                Appearance <span className={SCOPE}>This computer</span>
              </h3>
              <div className={SEGMENTED} role="radiogroup" aria-label="Appearance">
                {(["dark", "light", "system"] as const).map((a) => (
                  <Button
                    key={a}
                    type="button"
                    role="radio"
                    className={SEGMENT}
                    aria-checked={(d.appearance ?? "dark") === a}
                    onClick={() => {
                      change({ ...d, appearance: a });
                      applyAppearance(a);
                    }}
                  >
                    {a === "system" ? "Match the computer" : a[0]!.toUpperCase() + a.slice(1)}
                  </Button>
                ))}
              </div>
              <p className={TEXT.muted}>
                For the operator window. The output and stage display always show the slides as they
                are.
              </p>
            </section>
          )}
          {section === "bible" && (
            <section data-slot="settings-section" className={SECTION} aria-label="Bible">
              <h3 className={H3}>
                Bible <span className={SCOPE}>Every computer on the account</span>
              </h3>
              {bibles.length ? (
                <label className={FIELD_LABEL}>
                  <span>Default Bible</span>
                  <Select
                    aria-label="Default Bible"
                    value={defaultBible ?? ""}
                    onChange={(e) => onDefaultBible(e.target.value)}
                  >
                    {[...bibles]
                      .sort((a, b) => a.id.localeCompare(b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </Select>
                </label>
              ) : (
                <p className={TEXT.muted}>No Bibles yet: import one in the Scripture tab.</p>
              )}
              <p className={TEXT.muted}>
                The Scripture tab opens on it, verses found in a document are put in it, and
                listening suggests verses in it unless a computer chose another (Listening). Another
                Bible can still be picked for any passage.
              </p>
            </section>
          )}
          {section === "listening" && (
            <ListeningSettings
              d={d}
              change={change}
              listening={listening}
              bibles={bibles}
              defaultBible={defaultBible}
            />
          )}
          {section === "screens" && <ScreenSettings d={d} change={change} />}
          {section === "companion" && <CompanionSettings />}
          {section === "updates" && <UpdatesSettings live={live} />}
        </div>
      </div>
    </Dialog>
  );
}

/** The speech models, by kind: Omnilingual (in pieces, many languages), Nemotron (streaming, English, by how much it reads at a time), lighter streaming ones, and two together. */
const MODEL_GROUPS: {
  group: NonNullable<ListenModel["group"]> | ListenModel["family"];
  label: string;
  about: string;
}[] = [
  {
    group: "omnilingual",
    label: "Omnilingual",
    about: "Cebuano, English, Tagalog and more, mixed; each piece read as the speaker pauses",
  },
  {
    group: "transducer",
    label: "Nemotron",
    about:
      "English only, word by word as it's said; the less it reads at a time, the sooner each word, and the more work",
  },
  {
    group: "light",
    label: "Light",
    about:
      "English only, word by word: smaller streaming models for slower computers, mishearing more than Nemotron",
  },
  {
    group: "both",
    label: "Together",
    about: "Two models listening at once: the first to suggest a verse shows it",
  },
];
const STATUS_LABEL: Record<Status, string> = {
  recommended: "Recommended",
  works: "Works",
  slow: "Too slow",
  memory: "Not enough memory",
  unavailable: "Not here",
};
/** "today", "yesterday", else the date: when a model was tested here. */
const whenTested = (t: number) => {
  const day = (x: number) => new Date(new Date(x).toDateString()).getTime();
  const ago = Math.round((day(Date.now()) - day(t)) / 86_400_000);
  return ago === 0
    ? "today"
    : ago === 1
      ? "yesterday"
      : `on ${new Date(t).toLocaleDateString([], { month: "short", day: "numeric" })}`;
};
/** The model chosen, its state and its one next step (`.model-current`); green once ready. */
const MODEL_CURRENT = cn(
  "flex items-center gap-4 py-3 px-3.5 mt-1.5 mb-2.5 border border-line rounded-md bg-surface-2",
  "data-[state=ready]:border-[color:color-mix(in_srgb,var(--ok)_55%,var(--border))]",
);
/** The chosen model's state, in a small box (`.model-chip`): green when ready, accent getting ready. */
const MODEL_CHIP = cn(
  "flex-none font-semibold rounded-sm py-px px-1.5 border border-line text-fg-muted",
  "data-[state=ready]:text-ok data-[state=ready]:border-[color:color-mix(in_srgb,var(--ok)_50%,transparent)]",
  "data-[state=getting]:text-accent",
  "data-[state=getting]:border-[color:color-mix(in_srgb,var(--accent)_50%,transparent)]",
);
/** A model to choose (`.model-row`): its name and verdict, its languages on a line below. */
const MODEL_ROW =
  "grid grid-cols-[1fr_auto] gap-[2px_8px] text-left h-auto py-2 px-2.5 aria-checked:border-accent";
/** Downloaded, or loaded (MODEL_LOADED), beside a model's name (`.model-downloaded`). */
const MODEL_TAG =
  "ml-2 text-xs font-medium text-fg-muted border border-line rounded-sm py-0 px-[5px]";
const MODEL_LOADED = "text-ok border-[color:color-mix(in_srgb,var(--ok)_50%,transparent)]";
/** What the system check said of a model (`.model-status`), coloured by `data-status`. */
const MODEL_STATUS = cn(
  "text-xs text-fg-muted self-center",
  "data-[status=recommended]:text-accent data-[status=recommended]:font-semibold",
  "data-[status=slow]:text-warn data-[status=memory]:text-warn",
  "data-[status=unavailable]:text-fg-subtle",
);
/**
 * A section in Settings' list (`.settings-nav button`): clear until pointed at, the one shown
 * accent-soft. Pointed at, it shows the pointer's colour, even shown and pressed (that rule
 * outranked the others); the one shown keeps its colour pressed by the keyboard.
 */
const NAV_ITEM = cn(
  "justify-start enabled:hover:bg-surface-2 enabled:hover:active:bg-surface-2",
  "aria-[current]:bg-accent-soft aria-[current]:bg-position-[initial] aria-[current]:text-fg",
  "[&[aria-current]:enabled:active:not(:hover)]:bg-accent-soft",
);
const megabytes = (bytes: number) =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;

function ListeningSettings({
  d,
  change,
  listening,
  bibles,
  defaultBible,
}: {
  d: DeviceSettings;
  change(d: DeviceSettings): void;
  listening: Listening;
  bibles: { id: string; name: string }[];
  defaultBible: string | undefined;
}) {
  const [getting, setGetting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string>();
  const { listDevices } = listening;
  useEffect(() => listDevices(), [listDevices]);
  // what Presenter Companion has: the models downloaded (0.20 and later) and loaded now (0.22), looked at while this is open
  const [had, setHad] = useState<{ downloaded?: string[]; loaded?: string[] }>({});
  const look = useCallback(
    () =>
      void companionStatus(1500).then((s) =>
        setHad({ downloaded: s?.listening?.downloaded, loaded: s?.listening?.loaded }),
      ),
    [],
  );
  useEffect(() => {
    look();
    const timer = setInterval(look, 5000);
    return () => clearInterval(timer);
  }, [look]);
  const all_ = (list: string[] | undefined, m: ListenModel) =>
    Boolean(list && partsOf(m).every((p) => list.includes(p.id)));
  const isDownloaded = (m: ListenModel) => all_(had.downloaded, m);
  const isLoaded = (m: ListenModel) => all_(had.loaded, m);
  const { progress } = listening;
  // a check from before 0.16 (the page's speed) counts for nothing now
  const machine = typeof d.listenCheck?.speed === "number" ? d.listenCheck : undefined;
  const chosen = listenChoice();
  const all = machine ? verdicts(CHOICES, machine, measuredPace) : [];
  const verdictOf = (id: string) => all.find((v) => v.model.id === id);
  const share = progress?.total ? Math.round((progress.loaded / progress.total) * 100) : undefined;
  const choose = (id: string) => change({ ...d, listenModel: id });
  const runCheck = () => {
    setChecking(true);
    setCheckError(undefined);
    listening
      .check()
      .then((m) => {
        const next = { ...device(), listenCheck: m };
        // nothing chosen yet: the recommended one
        const best = verdicts(CHOICES, m, measuredPace).find((v) => v.status === "recommended");
        change(!d.listenModel && best ? { ...next, listenModel: best.model.id } : next);
      })
      .catch((e: unknown) => setCheckError(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setChecking(false);
        look();
      });
  };
  const getReady = () => {
    setGetting(true);
    const id = chosen.id;
    listening
      .prepare()
      .then(
        () => {
          const now = device();
          change({ ...now, listenTested: { ...now.listenTested, [id]: Date.now() } });
        },
        () => undefined,
      )
      .finally(() => {
        setGetting(false);
        look();
      });
  };
  const tested = d.listenTested?.[chosen.id];
  const verdict = verdictOf(chosen.id);
  const state: "getting" | "ready" | "downloaded" | "none" = getting
    ? "getting"
    : isLoaded(chosen)
      ? "ready"
      : isDownloaded(chosen)
        ? "downloaded"
        : "none";
  const STATE = {
    getting: "Getting ready",
    ready: "Ready to listen",
    downloaded: "Downloaded",
    none: "Not downloaded",
  } as const;

  return (
    <section data-slot="settings-section" className={SECTION} aria-label="Listening">
      <h3 className={H3}>
        Listening for verses <span className={SCOPE}>This computer</span>
      </h3>
      <p className={TEXT.muted}>
        Listen (in the top bar) hears the preacher and suggests the verses said (&ldquo;John three
        sixteen&rdquo;, &ldquo;Juan tres disisais&rdquo;) or quoted, above Preview. A click previews
        one; nothing goes live by itself unless autopilot (below) is on. The sound never leaves this
        computer: Presenter Companion hears it, running the speech model natively.
      </p>
      {listening.unavailable && (
        <p className={WARN} data-testid="listen-unavailable">
          {listening.unavailable}
        </p>
      )}
      <label className={FIELD_LABEL}>
        <span>Microphone</span>
        <Select
          aria-label="Microphone"
          value={d.listenDevice ?? ""}
          onChange={(e) => change({ ...d, listenDevice: e.target.value || undefined })}
        >
          <option value="">The computer&apos;s default</option>
          {listening.devices.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </label>
      <p className={TEXT.muted}>
        The sound board&apos;s feed (a line in or USB interface) hears the preacher best.
      </p>
      <label className={FIELD_LABEL}>
        <span>Verses from</span>
        <Select
          aria-label="Bible for suggestions"
          value={d.listenBible ?? ""}
          onChange={(e) => change({ ...d, listenBible: e.target.value || undefined })}
        >
          <option value="">
            {bibles.length
              ? `The default Bible (${bibles.find((b) => b.id === defaultBible)?.name ?? defaultBible})`
              : "No Bible yet: import one"}
          </option>
          {bibles.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </label>

      <Eyebrow as="h4">Speech model</Eyebrow>
      <div className={MODEL_CURRENT} data-state={state} data-testid="model-current">
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="font-semibold">
            {chosen.name} <span className={TEXT.muted}>{megabytes(modelBytes(chosen))}</span>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap text-xs" data-testid="model-state">
            <span className={MODEL_CHIP} data-state={state}>
              {STATE[state]}
            </span>
            <span className={TEXT.muted} data-testid="model-kept">
              {state === "getting"
                ? share !== undefined && share < 100
                  ? `Downloading, ${share}% of ${megabytes(modelBytes(chosen))}`
                  : "Loading it in Presenter Companion and timing it…"
                : state === "ready"
                  ? `Loaded in Presenter Companion.${tested ? ` Tested ${whenTested(tested)}.` : ""}`
                  : state === "downloaded"
                    ? "On this computer, not loaded yet: Listen loads it in a few seconds, or load it now."
                    : "Download it before the service, so listening works without the internet. Presenter Companion keeps it."}
            </span>
          </div>
          {state === "getting" && share !== undefined && share < 100 && (
            <div
              className="h-1 rounded-[2px] bg-line overflow-hidden"
              role="progressbar"
              aria-label="Downloading the speech model"
              aria-valuenow={share}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span
                className="block h-full bg-accent [transition:width_0.3s]"
                style={{ width: `${share}%` }}
              />
            </div>
          )}
          {!getting && listening.message && <p className={WARN}>{listening.message}</p>}
        </div>
        <Button
          type="button"
          variant={state === "ready" ? undefined : "primary"}
          className="flex-none"
          disabled={getting || Boolean(listening.unavailable)}
          onClick={getReady}
        >
          {state === "getting"
            ? "Getting ready…"
            : state === "ready"
              ? "Test again"
              : state === "downloaded"
                ? "Load and test"
                : "Download and test"}
        </Button>
      </div>
      {verdict && verdict.status !== "recommended" && verdict.status !== "works" && (
        <p className={WARN}>{verdict.why}</p>
      )}

      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={TEXT.muted} data-testid="machine">
          {machine
            ? `This computer: ${[
                machine.memoryGB ? `${Math.round(machine.memoryGB)} GB memory` : "",
                `${machine.cpus} cores`,
                machine.speed ? `${Math.round(machine.speed * 100)}% of an M4's speed` : "",
              ]
                .filter(Boolean)
                .join(" · ")}`
            : "Check this computer to see which models keep up here. Presenter Companion downloads the smallest one (330 MB) to time it."}
        </span>
        <Button
          type="button"
          disabled={checking || Boolean(listening.unavailable)}
          onClick={runCheck}
        >
          {checking
            ? `Checking…${share !== undefined ? ` ${share}%` : ""}`
            : machine
              ? "Check again"
              : "Check this computer"}
        </Button>
      </div>
      {checkError && <p className={WARN}>{checkError}</p>}
      <div className="flex flex-col gap-3 mt-2 mb-3" role="radiogroup" aria-label="Speech model">
        {MODEL_GROUPS.map((g) => (
          <div key={g.group} className="flex flex-col gap-1" role="group" aria-label={g.label}>
            <div className="text-xs pt-0 px-0.5 pb-0.5">
              <Eyebrow>{g.label}</Eyebrow> <span className={TEXT.muted}>{g.about}</span>
            </div>
            {CHOICES.filter((m) => (m.group ?? m.family) === g.group).map((m) => {
              const v = verdictOf(m.id);
              const on = chosen.id === m.id;
              const off = v && (v.status === "unavailable" || v.status === "memory");
              return (
                <Button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={MODEL_ROW}
                  disabled={Boolean(off) && !on}
                  onClick={() => choose(m.id)}
                >
                  <span data-slot="model-name" className="font-semibold">
                    {m.name} <span className={TEXT.muted}>{megabytes(modelBytes(m))}</span>
                    {isLoaded(m) ? (
                      <span className={cn(MODEL_TAG, MODEL_LOADED)}>Loaded</span>
                    ) : (
                      isDownloaded(m) && <span className={MODEL_TAG}>Downloaded</span>
                    )}
                  </span>
                  {v && (
                    <span className={MODEL_STATUS} data-status={v.status}>
                      {STATUS_LABEL[v.status]}
                    </span>
                  )}
                  <span className={cn(TEXT.muted, "col-span-full text-xs whitespace-normal")}>
                    {m.languages}
                    {v ? `. ${v.why}` : ""}
                  </span>
                </Button>
              );
            })}
          </div>
        ))}
      </div>

      <AutopilotSettings d={d} change={change} />
    </section>
  );
}

function AutopilotSettings({ d, change }: { d: DeviceSettings; change(d: DeviceSettings): void }) {
  const o = autopilotOf(d.listenAutopilot);
  const set = (next: Partial<Autopilot>) => change({ ...d, listenAutopilot: { ...o, ...next } });
  const seconds = (n: string, max: number) =>
    Math.max(0, Math.min(max, Math.round((Number(n) || 0) * 2) / 2));
  return (
    <>
      <Eyebrow as="h4">Autopilot</Eyebrow>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          aria-label="Autopilot"
          checked={o.on}
          onChange={(e) => set({ on: e.target.checked })}
        />{" "}
        Show the verses heard without a click
      </label>
      <label className={FIELD_LABEL}>
        <span>Verses heard go to</span>
        <Select
          aria-label="Autopilot shows verses in"
          disabled={!o.on}
          value={o.to}
          onChange={(e) => set({ to: e.target.value as Autopilot["to"] })}
        >
          <option value="live">The output</option>
          <option value="preview">Preview</option>
        </Select>
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          disabled={!o.on}
          checked={o.quotes}
          onChange={(e) => set({ quotes: e.target.checked })}
        />{" "}
        Verses quoted too, not only references said
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          disabled={!o.on}
          checked={o.ahead}
          onChange={(e) => set({ ahead: e.target.checked })}
        />{" "}
        In a passage being read, the next verse as one ends
      </label>
      <label className={FIELD_LABEL}>
        <span>Wait before showing one</span>
        <span className={ROW}>
          <Input
            aria-label="Seconds to wait"
            type="number"
            min={0}
            max={10}
            step={0.5}
            disabled={!o.on}
            value={o.wait}
            onChange={(e) => set({ wait: seconds(e.target.value, 10) })}
          />{" "}
          seconds
        </span>
      </label>
      <label className={FIELD_LABEL}>
        <span>Keep each verse up at least</span>
        <span className={ROW}>
          <Input
            aria-label="Seconds to keep a verse up"
            type="number"
            min={0}
            max={300}
            step={1}
            disabled={!o.on || o.to !== "live"}
            value={o.hold}
            onChange={(e) => set({ hold: seconds(e.target.value, 300) })}
          />{" "}
          seconds
        </span>
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          disabled={!o.on || o.to !== "live"}
          checked={o.interrupt}
          onChange={(e) => set({ interrupt: e.target.checked })}
        />{" "}
        It may replace a song or presentation on the output
      </label>
      <p className={TEXT.muted}>
        A verse said in full (&ldquo;John three sixteen&rdquo;), or a verse of the passage being
        read (&ldquo;verse seventeen&rdquo;), is shown after the wait; one said in the meantime
        takes its place, and one said within a few seconds after replaces it at once, so a reference
        corrected as it&apos;s said shows as corrected. A verse read without its reference is
        recognised only after several of its words: turn on &ldquo;Verses quoted&rdquo; for those. A
        passage of several verses follows the reading, a verse at a time; with &ldquo;the next verse
        as one ends&rdquo;, the next is up as soon as the last words of one are heard (if the
        preacher stops between verses to comment, the next is already up). A whole chapter is never
        shown by itself. The Heard strip shows what comes next, with Cancel, and its Autopilot
        switch pauses it.
      </p>
    </>
  );
}

const WINDOWS: { kind: WindowKind; label: string; key: "outputScreen" | "stageScreen" }[] = [
  { kind: "output", label: "Output (the audience screen)", key: "outputScreen" },
  { kind: "stage", label: "Stage display", key: "stageScreen" },
];

function ScreenSettings({ d, change }: { d: DeviceSettings; change(d: DeviceSettings): void }) {
  // undefined while looking; null when the browser can't say (yet)
  const [found, setFound] = useState<Screens | null | undefined>(undefined);
  useEffect(() => void getScreens(false).then(setFound), []);
  const where = (s: ScreenInfo | null, all: ScreenInfo[]) =>
    s ? screenName(s, all.indexOf(s)) : "a window on this screen";

  return (
    <section data-slot="settings-section" className={SECTION} aria-label="Screens">
      <h3 className={H3}>
        Screens <span className={SCOPE}>This computer</span>
      </h3>
      {found === undefined ? null : !found ? (
        canPlace() ? (
          <div className="flex flex-col items-start gap-2">
            <p className={TEXT.muted}>
              To open the output and stage display on your other screens, the browser needs your
              permission to see them.
            </p>
            <Button type="button" onClick={() => void getScreens(true).then(setFound)}>
              Find my screens
            </Button>
          </div>
        ) : (
          <p className={TEXT.muted}>
            This browser can't put windows on other screens; Chrome and Edge can. The output opens
            in a window: drag it to the projector and click it to fill the screen.
          </p>
        )
      ) : (
        <>
          <p className={TEXT.muted}>
            {found.screens.length === 1
              ? "One screen found. "
              : `${found.screens.length} screens found. `}
            Automatic puts the output on a screen other than this one, and the stage display on the
            next.
          </p>
          {WINDOWS.map(({ kind, label, key }) => {
            // where automatic would put it, given the other window's choice
            const auto = placeWindow(kind, found.screens, found.operator, {
              output: kind === "stage" ? d.outputScreen : undefined,
            });
            return (
              <label key={kind} className={FIELD_LABEL}>
                <span>{label}</span>
                <Select
                  className="w-full"
                  value={d[key] ?? ""}
                  onChange={(e) => change({ ...d, [key]: e.target.value || undefined })}
                >
                  <option value="">Automatic: {where(auto, found.screens)}</option>
                  {found.screens.map((s, i) => (
                    <option key={screenKey(s)} value={screenKey(s)}>
                      {screenName(s, i)}
                      {found.operator && screenKey(found.operator) === screenKey(s)
                        ? ", this screen"
                        : ""}
                    </option>
                  ))}
                  <option value="window">A window on this screen</option>
                </Select>
              </label>
            );
          })}
          <p className={TEXT.muted}>
            {desktop
              ? "Changes apply the next time the window opens."
              : "Changes apply the next time the window opens. The browser may ask for a click to fill the screen."}
          </p>
        </>
      )}
      <label data-slot="check" className={CHECK}>
        <Checkbox
          checked={d.outputOnLive !== false}
          onChange={(e) => change({ ...d, outputOnLive: e.target.checked })}
        />{" "}
        Open the output when something goes live
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          checked={Boolean(d.stageOnLive)}
          onChange={(e) => change({ ...d, stageOnLive: e.target.checked })}
        />{" "}
        Open the stage display when something goes live
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          checked={d.liveSlideshows !== false}
          onChange={(e) => change({ ...d, liveSlideshows: e.target.checked })}
        />{" "}
        Play PowerPoint animations on the output
      </label>
      <label data-slot="check" className={CHECK}>
        <Checkbox
          disabled={d.liveSlideshows === false}
          checked={Boolean(d.libreOfficeSlideshows)}
          onChange={(e) => change({ ...d, libreOfficeSlideshows: e.target.checked })}
        />{" "}
        Play them in LibreOffice where PowerPoint can't
      </label>
      <p className={TEXT.muted}>
        PowerPoint plays the presentation itself, through the companion app. LibreOffice, in Chrome
        and Edge, plays most of it. Otherwise, and while one opens, the output shows its slides as
        pictures.
      </p>
    </section>
  );
}
