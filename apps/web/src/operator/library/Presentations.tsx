import {
  Brush,
  Download,
  FileDown,
  FilePen,
  Palette,
  Pencil,
  Plus,
  Presentation as PresentationIcon,
  Sparkles,
  Trash2,
} from "lucide-react";
import { presentationSlides, type Presentation } from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { startDrag } from "../state/drag.ts";
import { Empty, ICON, IconButton } from "../../shared/ui/index.ts";
import type { NewItem, LibraryProps } from "./types.ts";
import { Card, CARD_W, CardMenu } from "./Card.tsx";

const presentationItem = (p: Presentation): NewItem => ({
  type: "presentation",
  presentationId: p.id,
  title: p.title,
});

export function Presentations({
  presentations,
  onPreview,
  onAdd,
  onImport,
  onDeletePresentation,
  onDownloadOriginal,
  onEditPresentation,
  onDrawPresentation,
  onRenamePresentation,
  onNewPresentation,
  onTemplateFrom,
  onAiFromFile,
  officeApps,
}: LibraryProps) {
  if (!presentations.length)
    return (
      <Empty icon={PresentationIcon} title="No presentations yet">
        Import PowerPoint, Word or PDF files, or an EasyWorship package or profile, or make one.
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </button>
          <button type="button" onClick={onNewPresentation}>
            <Plus {...ICON} aria-hidden /> New presentation
          </button>
        </span>
      </Empty>
    );
  return (
    <div className="library-body">
      <div className="library-toolbar">
        <span className="muted count">
          {presentations.length} {presentations.length === 1 ? "presentation" : "presentations"}
        </span>
        <span className="spacer" />
        <button type="button" onClick={onNewPresentation}>
          <Plus {...ICON} aria-hidden /> New presentation
        </button>
      </div>
      <ul className="card-grid">
        {presentations.map((p) => (
          <Card
            key={p.id}
            testId="presentation-item"
            title={p.title}
            meta={
              <span data-testid="slide-count">
                {p.slides.length} {p.slides.length === 1 ? "slide" : "slides"}
              </span>
            }
            thumb={
              <SlideView
                slide={presentationSlides(p)[0] ?? null}
                theme={null}
                width={CARD_W}
                still
              />
            }
            actions={
              <>
                <IconButton
                  icon={Plus}
                  label="Add to schedule"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdd(presentationItem(p));
                  }}
                />
                <CardMenu
                  label={`Actions for ${p.title}`}
                  entries={[
                    // in Office or LibreOffice: a deck's PowerPoint file; a document's pages, the document, when it was kept
                    ...(!p.slides.some((s) => s.page) ||
                    (p.source && /\.(docx|pptx)$/i.test(p.source))
                      ? [
                          {
                            label: `Edit in ${officeApps.editor(p.slides.some((s) => s.page) && /\.docx$/i.test(p.source ?? "") ? "docx" : "pptx")}`,
                            icon: Pencil,
                            onSelect: () => onEditPresentation(p),
                          },
                        ]
                      : []),
                    // a deck with slides not drawn yet (but those with a video, which neither draws)
                    ...(p.slides.some((s) => !s.page && !s.drawn && s.background?.kind !== "video")
                      ? [
                          {
                            label: `Draw with ${officeApps.drawer}`,
                            icon: Brush,
                            onSelect: () => onDrawPresentation(p),
                          },
                        ]
                      : []),
                    { label: "Rename…", icon: FilePen, onSelect: () => onRenamePresentation(p) },
                    // a document's pages, its original kept: its slides and verses by AI, any time
                    ...(p.slides.some((s) => s.page) && p.source && /\.(docx|pdf)$/i.test(p.source)
                      ? [
                          {
                            label: "Slides and verses from it (AI)…",
                            icon: Sparkles,
                            onSelect: () => onAiFromFile(p.source!),
                          },
                        ]
                      : []),
                    // a deck's look, for slides made later
                    ...(p.slides.some((s) => !s.kind && !s.page && s.texts.length)
                      ? [
                          {
                            label: "Make a template from its look",
                            icon: Palette,
                            onSelect: () => onTemplateFrom(p),
                          },
                        ]
                      : []),
                    ...(p.source
                      ? [
                          {
                            label: "Download the file",
                            icon: FileDown,
                            hint: p.source.split(".").pop()!.toUpperCase(),
                            onSelect: () => onDownloadOriginal(p),
                          },
                        ]
                      : []),
                    "separator",
                    {
                      label: "Delete",
                      icon: Trash2,
                      danger: true,
                      onSelect: () => onDeletePresentation(p),
                    },
                  ]}
                />
              </>
            }
            draggable
            onDragStart={(e) => startDrag(e, { kind: "new", item: presentationItem(p) })}
            onClick={() => onPreview(presentationItem(p))}
            onDoubleClick={() => onAdd(presentationItem(p))}
          />
        ))}
      </ul>
    </div>
  );
}
