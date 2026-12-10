import { Ellipsis, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import {
  isBuiltIn,
  presentationSlides,
  templateOf,
  templateSlide,
  themesOf,
  type Theme,
} from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { startDrag } from "../state/drag.ts";
import {
  Button,
  cn,
  Eyebrow,
  ICON,
  Menu,
  type MenuEntry,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import type { LibraryProps } from "./types.ts";
import { Card, CARD_ACTION, CARD_W } from "./Card.tsx";
import { BODY, CARD_GRID, HINT } from "./classes.ts";

/** A section's header: its title, how many, and its buttons, smaller than a toolbar's. */
const SECTION_HEAD = "flex items-center gap-2 pt-3 px-3 pb-0";
const SECTION_BUTTON = "h-6.5 text-sm";

const SAMPLE = {
  label: "",
  lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
  caption: "Amazing Grace - John Newton\nPublic Domain",
};

/** What a slide template looks like on a card: a point, its heading and its text. */
const templatePreview = (t: Theme) =>
  presentationSlides({
    id: t.id,
    title: t.title,
    looping: false,
    slides: [
      templateSlide(
        t,
        "point",
        ["Saved by grace"],
        ["Through faith, and that not of yourselves: it is the gift of God."],
      ),
    ],
  })[0]!;

export function Themes({
  themes,
  settings,
  onSetDefaultTheme,
  onApplyTheme,
  onEditTheme,
  onCopyTheme,
  onDeleteTheme,
  onTemplateByAi,
  onEditTemplate,
  onRenameTemplate,
  officeApps,
}: LibraryProps) {
  const templates = themesOf("presentation", themes);
  const edited = (t: Theme) => isBuiltIn(t) && themes.some((x) => x.id === t.id);
  /** Delete, or for a built-in one, back to how it came. */
  const removeEntry = (t: Theme): MenuEntry =>
    isBuiltIn(t)
      ? {
          label: "Reset to original",
          icon: RotateCcw,
          disabled: !edited(t),
          onSelect: () => onDeleteTheme(t),
        }
      : { label: "Delete", icon: Trash2, danger: true, onSelect: () => onDeleteTheme(t) };
  const currentTemplate = templateOf(settings.presentationTemplateId, themes).id;
  return (
    <div
      className={cn(BODY, "[&>section+section]:border-t [&>section+section]:border-t-surface-0")}
    >
      {(["song", "scripture"] as const).map((kind) => {
        const list = themesOf(kind, themes);
        const current =
          (kind === "song" ? settings.songThemeId : settings.scriptureThemeId) ?? `default-${kind}`;
        return (
          <section key={kind}>
            <header className={SECTION_HEAD}>
              <Eyebrow as="h3">{kind === "song" ? "Song themes" : "Scripture themes"}</Eyebrow>
              <span className={TEXT.muted}>{list.length}</span>
              <Spacer />
              <Button type="button" className={SECTION_BUTTON} onClick={() => onEditTheme(kind)}>
                <Plus {...ICON} aria-hidden /> New {kind} theme
              </Button>
            </header>
            <ul className={CARD_GRID}>
              {list.map((t) => {
                return (
                  <Card
                    key={t.id}
                    testId="theme-card"
                    data-default={t.id === current || undefined}
                    selected={t.id === current}
                    title={t.title}
                    meta={t.id === current ? "Default" : undefined}
                    thumb={<SlideView slide={SAMPLE} theme={t} width={CARD_W} still />}
                    actions={
                      <Menu
                        label="Theme actions"
                        triggerClassName={CARD_ACTION}
                        trigger={<Ellipsis {...ICON} aria-hidden />}
                        align="end"
                        entries={[
                          {
                            label: "Set as default",
                            disabled: t.id === current,
                            onSelect: () => onSetDefaultTheme(t),
                          },
                          { label: "Apply to selected item", onSelect: () => onApplyTheme(t) },
                          "separator",
                          { label: "Edit", onSelect: () => onEditTheme(t) },
                          { label: "Duplicate", onSelect: () => onCopyTheme(t) },
                          "separator",
                          removeEntry(t),
                        ]}
                      />
                    }
                    draggable
                    onDragStart={(e) => startDrag(e, { kind: "theme", id: t.id })}
                    onDoubleClick={() => onEditTheme(t)}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
      <section aria-label="Slide templates">
        <header className={SECTION_HEAD}>
          <Eyebrow as="h3">Slide templates</Eyebrow>
          <span className={TEXT.muted}>{templates.length}</span>
          <Spacer />
          <Button type="button" className={SECTION_BUTTON} onClick={onTemplateByAi}>
            <Sparkles {...ICON} aria-hidden /> Make one with AI…
          </Button>
          <Button type="button" className={SECTION_BUTTON} onClick={() => onEditTemplate("new")}>
            <Plus {...ICON} aria-hidden /> New template
          </Button>
        </header>
        <p className={cn(TEXT.muted, "mt-0 mx-0 mb-2.5")}>
          The look of slides made from a document, and of new presentations. A template is edited in
          LibreOffice: an example of each kind of slide, styled as the slides should be.
        </p>
        <ul className={CARD_GRID}>
          {templates.map((t) => {
            return (
              <Card
                key={t.id}
                testId="template-card"
                selected={t.id === currentTemplate}
                title={t.title}
                meta={
                  t.id === currentTemplate
                    ? "Default"
                    : isBuiltIn(t)
                      ? edited(t)
                        ? "Built in, edited"
                        : "Built in"
                      : undefined
                }
                thumb={<SlideView slide={templatePreview(t)} theme={null} width={CARD_W} still />}
                actions={
                  <Menu
                    label={`Actions for ${t.title}`}
                    triggerClassName={CARD_ACTION}
                    trigger={<Ellipsis {...ICON} aria-hidden />}
                    align="end"
                    entries={[
                      {
                        label: "Set as default",
                        disabled: t.id === currentTemplate,
                        onSelect: () => onSetDefaultTheme(t),
                      },
                      "separator",
                      {
                        label: `Edit in ${officeApps.editor("pptx")}`,
                        onSelect: () => onEditTemplate(t),
                      },
                      { label: "Rename…", onSelect: () => onRenameTemplate(t) },
                      { label: "Duplicate", onSelect: () => onCopyTheme(t) },
                      "separator",
                      removeEntry(t),
                    ]}
                  />
                }
                onDoubleClick={() => onEditTemplate(t)}
              />
            );
          })}
        </ul>
      </section>
      <p className={HINT}>Drag a theme onto a schedule item to use it for that item only.</p>
    </div>
  );
}
