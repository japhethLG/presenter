// Which editors, dialogs and panels are open, and what for.
import { useState } from "react";
import type { Presentation, Song, Theme } from "@presenter/core";
import type { SettingsSection } from "../settings/Settings.tsx";

/** A file open in LibreOffice (OfficeEditor.tsx), or in PowerPoint or Word (OfficeAppEditor.tsx), and what its save makes of it. */
export interface EditingFile {
  title: string;
  name: string;
  bytes: ArrayBuffer;
  /** Not kept until saved. */
  isNew?: boolean;
  /** A PDF is saved with it, to draw its pages or slides again from. */
  pdf?: boolean;
  /** Its file as saved, its PDF (empty unless `pdf`), and the Office app that saved them (none: LibreOffice). */
  save(file: ArrayBuffer, pdf: ArrayBuffer, by?: "PowerPoint" | "Word"): Promise<void>;
}

export function useDialogs() {
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  // a file open in LibreOffice (OfficeEditor.tsx): a deck's PowerPoint file, the document a presentation's pages show, a slide template's file
  const [editingFile, setEditingFile] = useState<EditingFile | null>(null);
  // a slide template made by AI from a description (TemplateAi.tsx)
  const [aiTemplateOpen, setAiTemplateOpen] = useState(false);
  // the remote's panel (useRemoteHost.ts runs the remote)
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // the Settings dialog, open at a section, or at the one shown last
  const [settingsOpen, setSettingsOpen] = useState<false | true | SettingsSection>(false);
  // slides and verses by AI (DocumentSlides.tsx): open, with the document it was opened for, if any
  const [aiDocument, setAiDocument] = useState<{
    doc?: { name: string; bytes: ArrayBuffer };
  } | null>(null);
  // a presentation about to be deleted, asked about first (DeletePresentation.tsx)
  const [deleting, setDeleting] = useState<Presentation | null>(null);
  return {
    editing,
    setEditing,
    editingTheme,
    setEditingTheme,
    editingFile,
    setEditingFile,
    aiTemplateOpen,
    setAiTemplateOpen,
    remoteOpen,
    setRemoteOpen,
    helpOpen,
    setHelpOpen,
    settingsOpen,
    setSettingsOpen,
    aiDocument,
    setAiDocument,
    deleting,
    setDeleting,
  };
}

export type Dialogs = ReturnType<typeof useDialogs>;
