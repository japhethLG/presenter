// The library: songs, themes and slide templates, presentations, Bibles, collections, and media,
// links and kept files; loading it, and saving and deleting what only the library uses.
import { useCallback, useEffect, useMemo, useState } from "react";
import { gunzipSync } from "fflate";
import {
  embedOf,
  isBuiltIn,
  openBible,
  readEwb,
  templateFiles,
  themesOf,
  type EwBible,
  type NewScheduleItem,
  type Presentation,
  type Song,
  type Theme,
} from "@presenter/core";
import { sqlJs } from "../../shared/platform/platform.ts";
import {
  docs,
  dropUnusedFiles,
  getAll,
  putAll,
  putDoc,
  putFile,
  remove,
  sweepFiles,
  upgraded,
  type Collection,
  type Settings,
  type StoredMedia,
} from "../../shared/data/store.ts";
import { fetchLink, getFile, linkInfo } from "../../shared/data/sync.ts";
import { MAX_MEDIA, MEDIA_FILES, mimeOf, presentationFiles } from "./libraryFiles.ts";
import type { Dialogs } from "./useDialogs.ts";
import type { SetStatus } from "./useStatus.ts";

export function useLibrary({
  settings,
  saveSettings,
  setStatus,
  setEditingTheme,
}: Pick<Dialogs, "setEditingTheme"> & {
  settings: Settings;
  saveSettings: (next: Settings) => void;
  setStatus: SetStatus;
}) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [media, setMedia] = useState<string[]>([]);
  // videos and pages on other sites, kept in the library (StoredMedia under Links/)
  const [links, setLinks] = useState<StoredMedia[]>([]);
  // documents kept from deleted presentations (Media, Documents): their originals, under Files/
  const [files, setFiles] = useState<StoredMedia[]>([]);
  const [bibles, setBibles] = useState(new Map<string, EwBible>());
  const [collections, setCollections] = useState<Collection[]>(() => docs("collections"));

  // ---- loading

  const reload = useCallback(async () => {
    await upgraded;
    const SQL = await sqlJs();
    const [s, t, b, m, p] = await Promise.all([
      getAll("songs"),
      getAll("themes"),
      getAll("bibles"),
      getAll("media"),
      getAll("presentations"),
    ]);
    setSongs(s.sort((a, b) => a.title.localeCompare(b.title)));
    setThemes(t);
    setPresentations(p.sort((a, b) => a.title.localeCompare(b.title)));
    setMedia(
      m
        .map((x) => x.path)
        .filter((p) => /^(Images|Videos)\//.test(p))
        .sort(),
    );
    setFiles(
      m.filter((x) => x.path.startsWith("Files/")).sort((a, b) => a.path.localeCompare(b.path)),
    );
    setLinks(
      m
        .filter((x) => x.path.startsWith("Links/") && x.url)
        .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "")),
    );
    // a Bible synced from another device is fetched the first time (a few MB)
    const opened = await Promise.all(
      b.map(async (x) => {
        const file = await getFile(x.hash);
        if (!file) return null;
        const bytes = new Uint8Array(await file.arrayBuffer());
        // one Bible this version can't read (a newer format, a damaged file) leaves the others working
        try {
          if (x.format && x.format !== "ewb" && x.format !== "json")
            throw new Error(`a newer format (${x.format}): update Presenter`);
          return [
            x.id,
            x.format === "json"
              ? openBible(JSON.parse(new TextDecoder().decode(gunzipSync(bytes))))
              : readEwb(new SQL.Database(bytes)),
          ] as const;
        } catch (e) {
          setStatus(`${x.name}: can't open it (${(e as Error).message})`, "error");
          return null;
        }
      }),
    );
    setBibles(new Map(opened.filter((x) => x !== null)));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);
  // once, a little after the window opens (the library loads first): the files kept here that nothing names any more (store.ts)
  useEffect(() => {
    const timer = setTimeout(() => void upgraded.then(sweepFiles), 10_000);
    return () => clearTimeout(timer);
  }, []);

  // ---- files

  /** A library file saved to the computer, under its own name. */
  async function downloadFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = path.split("/").pop()!;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  /** The file a presentation is (its PowerPoint file, or the document its pages show), saved to the computer. */
  const downloadOriginal = (p: Presentation) => p.source && downloadFile(p.source);

  async function deleteFile(path: string) {
    const name = path.split("/").pop()!;
    if (!confirm(`Delete "${name}"? It isn't kept anywhere else in the library.`)) return;
    const record = (await getAll("media")).find((m) => m.path === path);
    await remove("media", path);
    if (record) await dropUnusedFiles([record.hash]);
    setFiles((all) => all.filter((f) => f.path !== path));
    setStatus(`Deleted "${name}"`);
  }

  /**
   * Adds pictures and videos to the library, under Images/ and Videos/; returns
   * their paths and a line reporting it. A name already taken by another file
   * gets a number ("Sky (2).jpg"): replacing it would change every theme and
   * schedule item that shows it. The same file under the same name is already here.
   */
  async function addMedia(files: File[]): Promise<{ paths: string[]; report: string }> {
    const have = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const paths: string[] = [];
    const problems: string[] = [];
    for (const file of files) {
      const type = mimeOf(file.name);
      const folder = type.startsWith("image/")
        ? "Images"
        : type.startsWith("video/")
          ? "Videos"
          : null;
      if (!folder || !MEDIA_FILES.test(file.name)) {
        problems.push(
          `${file.name}: not a picture or video this app can show (JPEG, PNG, GIF, WebP, SVG; MP4, WebM, MOV)`,
        );
        continue;
      }
      if (file.size > MAX_MEDIA) {
        problems.push(`${file.name}: too large (over 1 GB); make a smaller copy`);
        continue;
      }
      setStatus(`Adding ${file.name}…`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = await putFile(bytes, type);
      const dot = file.name.lastIndexOf(".");
      const [stem, ext] =
        dot > 0 ? [file.name.slice(0, dot), file.name.slice(dot)] : [file.name, ""];
      let path = `${folder}/${file.name}`;
      for (let n = 2; have.has(path) && have.get(path) !== hash; n++)
        path = `${folder}/${stem} (${n})${ext}`;
      if (have.get(path) !== hash) {
        await putAll("media", [{ path, hash, type, size: bytes.length }]);
        have.set(path, hash);
      }
      paths.push(path);
    }
    await reload();
    const pictures = paths.filter((p) => p.startsWith("Images/")).length;
    const videos = paths.length - pictures;
    const added = [
      pictures && `${pictures} ${pictures === 1 ? "picture" : "pictures"}`,
      videos && `${videos} ${videos === 1 ? "video" : "videos"}`,
    ]
      .filter(Boolean)
      .join(" and ");
    return { paths, report: [added && `Added ${added}`, ...problems].filter(Boolean).join("; ") };
  }

  /** Adds pictures and videos and says so; returns their paths. */
  async function uploadMedia(files: File[]): Promise<string[]> {
    const { paths, report } = await addMedia(files);
    setStatus(report, paths.length < files.length ? "error" : "info");
    return paths;
  }

  // ---- themes

  async function saveTheme(theme: Theme) {
    await putAll("themes", [theme]);
    setThemes((list) =>
      list.some((t) => t.id === theme.id)
        ? list.map((t) => (t.id === theme.id ? theme : t))
        : [...list, theme],
    );
    setEditingTheme(null);
    setStatus(
      theme.kind === "presentation"
        ? `Saved the template "${theme.title}"`
        : `Saved theme "${theme.title}"`,
    );
  }

  /** The templates to choose from: the built-in ones, then the library's. */
  const templates = useMemo(() => themesOf("presentation", themes), [themes]);

  /** Removes the files only template `t` kept, not those another template, one of `kept`, or a presentation uses. */
  async function dropTemplateFiles(t: Theme, kept: Theme[] = []) {
    const others = new Set([
      ...[...themes.filter((x) => x.id !== t.id), ...kept].flatMap(templateFiles),
      ...presentations.flatMap(presentationFiles),
    ]);
    const stored = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const own = [...new Set(templateFiles(t))].filter(
      (f) => f.startsWith("Templates/") && !others.has(f) && stored.has(f),
    );
    for (const f of own) await remove("media", f);
    await dropUnusedFiles(own.map((f) => stored.get(f)!));
  }

  async function deleteTheme(theme: Theme) {
    await remove("themes", theme.id);
    setThemes((list) => list.filter((t) => t.id !== theme.id));
    await dropTemplateFiles(theme);
    // a built-in one is back as it came, and stays wherever it was used
    if (isBuiltIn(theme)) return setStatus(`Reset "${theme.title}" to the original`);
    // whatever used it falls back to the default theme of its kind
    if (
      settings.songThemeId === theme.id ||
      settings.scriptureThemeId === theme.id ||
      settings.presentationTemplateId === theme.id
    )
      saveSettings({
        ...settings,
        songThemeId: settings.songThemeId === theme.id ? undefined : settings.songThemeId,
        scriptureThemeId:
          settings.scriptureThemeId === theme.id ? undefined : settings.scriptureThemeId,
        presentationTemplateId:
          settings.presentationTemplateId === theme.id
            ? undefined
            : settings.presentationTemplateId,
      });
    setEditingTheme(null);
    setStatus(
      theme.kind === "presentation"
        ? `Deleted the template "${theme.title}"`
        : `Deleted theme "${theme.title}"`,
    );
  }

  // ---- collections

  const saveCollection = (c: Collection) => {
    putDoc("collections", c.id, c);
    setCollections(docs("collections"));
  };
  const deleteCollection = (c: Collection) => {
    putDoc("collections", c.id, null);
    setCollections(docs("collections"));
    setStatus(`Deleted the collection "${c.title}"`);
  };

  // ---- links: videos and pages on other sites, and files to download from them

  /** Keeps a video or page link in the library; returns its record. */
  async function addLink(url: string, title: string): Promise<StoredMedia | null> {
    const embed = embedOf(url);
    if (!embed) return null;
    const info = embed.thumbnail ? {} : await linkInfo(url);
    const record: StoredMedia = {
      path: `Links/${crypto.randomUUID()}`,
      hash: "",
      type: "text/uri-list",
      size: 0,
      url,
      title: title.trim() || embed.site,
      site: embed.site,
      ...(info.thumbnail ? { thumbnail: info.thumbnail } : {}),
    };
    await putAll("media", [record]);
    await reload();
    setStatus(`Added the link "${record.title}"`);
    return record;
  }

  /** A link's schedule item. */
  const linkItem = (l: StoredMedia): NewScheduleItem => ({
    type: "embed",
    url: l.url!,
    title: l.title ?? l.site ?? "Link",
    ...(l.thumbnail ? { thumbnail: l.thumbnail } : {}),
  });

  /** A picture or video at a link, fetched through the server and kept in the library like one added from the computer. */
  async function downloadLink(url: string): Promise<string | null> {
    setStatus("Downloading…");
    try {
      const blob = await fetchLink(url);
      const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "download");
      const { paths, report } = await addMedia([new File([blob], name, { type: blob.type })]);
      setStatus(report, paths.length ? "info" : "error");
      return paths[0] ?? null;
    } catch (e) {
      const why = (e as Error).message.replace(/^fetch: \d+\s*/, "");
      setStatus(
        why ? `Couldn't download it: ${why}` : "Sign in to an account to download links.",
        "error",
      );
      return null;
    }
  }

  /**
   * Removes the files only `p` used (its pictures, pages and original), not the
   * media tab's, nor any another presentation, or one of `kept`, uses.
   */
  async function dropFilesOf(p: Presentation, kept: Presentation[] = []) {
    const others = new Set([
      ...[...presentations.filter((x) => x.id !== p.id), ...kept].flatMap(presentationFiles),
      ...themes.flatMap(templateFiles),
    ]);
    const stored = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const own = [...new Set(presentationFiles(p))].filter(
      (f) => !/^(Images|Videos)\//.test(f) && !others.has(f) && stored.has(f),
    );
    for (const f of own) await remove("media", f);
    await dropUnusedFiles(own.map((f) => stored.get(f)!));
  }

  /** The default Bible's abbreviation: the one chosen, while there; else the first. */
  const defaultBible =
    settings.bibleId && bibles.has(settings.bibleId)
      ? settings.bibleId
      : [...bibles.keys()].sort()[0];

  return {
    songs,
    setSongs,
    themes,
    setThemes,
    presentations,
    setPresentations,
    media,
    setMedia,
    links,
    setLinks,
    files,
    setFiles,
    bibles,
    setBibles,
    collections,
    setCollections,
    reload,
    downloadFile,
    downloadOriginal,
    deleteFile,
    addMedia,
    uploadMedia,
    saveTheme,
    templates,
    dropTemplateFiles,
    deleteTheme,
    saveCollection,
    deleteCollection,
    addLink,
    linkItem,
    downloadLink,
    dropFilesOf,
    defaultBible,
  };
}

export type Library = ReturnType<typeof useLibrary>;
