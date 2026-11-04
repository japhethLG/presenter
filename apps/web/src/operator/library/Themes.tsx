import { Ellipsis, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import {
  isBuiltIn,
  presentationSlides,
  templateOf,
  templateSlide,
  themesOf,
  type Theme,
} from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { startDrag } from "../state/drag.ts";
import { ICON, Menu, type MenuEntry } from "../../shared/ui/index.ts";
import type { LibraryProps } from "./types.ts";
import { Card, CARD_W } from "./Card.tsx";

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
    <div className="library-body">
      {(["song", "scripture"] as const).map((kind) => {
        const list = themesOf(kind, themes);
        const current =
          (kind === "song" ? settings.songThemeId : settings.scriptureThemeId) ?? `default-${kind}`;
        return (
          <section key={kind} className="theme-section">
            <header className="section-head">
              <h3 className="eyebrow">{kind === "song" ? "Song themes" : "Scripture themes"}</h3>
              <span className="muted">{list.length}</span>
              <span className="spacer" />
              <button type="button" onClick={() => onEditTheme(kind)}>
                <Plus {...ICON} aria-hidden /> New {kind} theme
              </button>
            </header>
            <ul className="card-grid">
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
                        className="card-menu"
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
      <section className="theme-section" aria-label="Slide templates">
        <header className="section-head">
          <h3 className="eyebrow">Slide templates</h3>
          <span className="muted">{templates.length}</span>
          <span className="spacer" />
          <button type="button" onClick={onTemplateByAi}>
            <Sparkles {...ICON} aria-hidden /> Make one with AI…
          </button>
          <button type="button" onClick={() => onEditTemplate("new")}>
            <Plus {...ICON} aria-hidden /> New template
          </button>
        </header>
        <p className="muted section-note">
          The look of slides made from a document, and of new presentations. A template is edited in
          LibreOffice: an example of each kind of slide, styled as the slides should be.
        </p>
        <ul className="card-grid">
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
                    className="card-menu"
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
      <p className="hint">Drag a theme onto a schedule item to use it for that item only.</p>
    </div>
  );
}
