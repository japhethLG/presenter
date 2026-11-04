import { useMemo, useState } from "react";
import {
  Ellipsis,
  Library as LibraryIcon,
  ListMusic,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { accepts, dragged } from "../state/drag.ts";
import { Button, cn, ICON, IconButton, Input, Menu } from "../../shared/ui/index.ts";
import type { LibraryProps } from "./types.ts";
import { tagsOf } from "./text.ts";

/**
 * A filter: a quiet row, accent-soft while chosen. `button:hover` outranked its clear background, so
 * under the pointer it is surface-3, chosen or not.
 */
const FILTER_BUTTON = cn(
  "w-full px-2 justify-start gap-2",
  "aria-pressed:bg-accent-soft aria-pressed:bg-position-[initial] aria-pressed:text-fg",
  "[&_svg]:text-fg-subtle aria-pressed:[&_svg]:text-accent",
);
const FILTER_NAME = "flex-1 min-w-0 overflow-hidden text-ellipsis text-left";
const FILTER_COUNT = "text-fg-subtle text-xs tabular-nums";
const FILTER_HEAD = cn(
  "flex items-center justify-between h-7 mt-2 py-0 pr-0.5 pl-2",
  "text-xs font-semibold tracking-[0.04em] uppercase text-fg-subtle",
);
const FILTER_LIST = "m-0 p-0 list-none flex flex-col gap-0.5";
const FILTER_ITEM = "group/filter relative flex items-center rounded-sm";

export type Filter =
  | { kind: "all" }
  | { kind: "collection"; id: string }
  | { kind: "tag"; tag: string };

/** A name typed in place: Enter or leaving the field keeps it, Escape drops it. */
function NameInput({
  initial,
  label,
  onDone,
}: {
  initial: string;
  label: string;
  onDone(name: string | null): void;
}) {
  const [value, setValue] = useState(initial);
  const finish = () => onDone(value.trim() || null);
  return (
    <Input
      className="w-full h-7"
      aria-label={label}
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null);
        }
      }}
    />
  );
}

/** The songs tab's left column: all songs, the collections (drop songs on them), the tags. */
export function SongFilters({
  songs,
  collections,
  onSaveCollection,
  onDeleteCollection,
  filter,
  setFilter,
}: LibraryProps & { filter: Filter; setFilter(f: Filter): void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const tags = useMemo(() => {
    const count = new Map<string, number>();
    for (const s of songs)
      for (const t of new Set(tagsOf(s).map((x) => x.toLowerCase())))
        count.set(t, (count.get(t) ?? 0) + 1);
    const names = new Map(
      songs.flatMap((s) => tagsOf(s).map((t) => [t.toLowerCase(), t] as const)),
    );
    return [...count]
      .map(([key, n]) => ({ tag: names.get(key)!, n }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [songs]);
  const known = new Set(songs.map((s) => s.id));
  const sorted = [...collections].sort((a, b) => a.title.localeCompare(b.title));
  const isOn = (f: Filter) => JSON.stringify(f) === JSON.stringify(filter);
  const create = (title: string | null) => {
    setEditing(null);
    if (!title) return;
    const c = { id: crypto.randomUUID(), title, songIds: [] };
    onSaveCollection(c);
    setFilter({ kind: "collection", id: c.id });
  };
  return (
    <nav
      className="flex-none w-47 overflow-auto py-2 px-1.5 flex flex-col gap-0.5 border-r border-r-surface-0"
      aria-label="Song filters"
    >
      <Button
        type="button"
        variant="ghost"
        className={FILTER_BUTTON}
        aria-pressed={isOn({ kind: "all" })}
        onClick={() => setFilter({ kind: "all" })}
      >
        <LibraryIcon {...ICON} aria-hidden />{" "}
        <span data-slot="filter-name" className={FILTER_NAME}>
          All songs
        </span>{" "}
        <span data-slot="filter-count" className={FILTER_COUNT}>
          {songs.length}
        </span>
      </Button>
      <div className={FILTER_HEAD}>
        <span>Collections</span>
        <IconButton
          icon={Plus}
          label="New collection"
          className="w-6 h-6"
          onClick={() => setEditing("new")}
        />
      </div>
      <ul className={FILTER_LIST}>
        {sorted.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <NameInput
                initial={c.title}
                label="Collection name"
                onDone={(title) => {
                  setEditing(null);
                  if (title) onSaveCollection({ ...c, title });
                }}
              />
            </li>
          ) : (
            <li
              key={c.id}
              className={cn(FILTER_ITEM, "data-drop:[box-shadow:inset_0_0_0_2px_var(--accent)]")}
              data-testid="collection"
              data-drop={dropOn === c.id || undefined}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                setDropOn(c.id);
              }}
              onDragLeave={() => setDropOn(null)}
              onDrop={(e) => {
                setDropOn(null);
                const what = dragged(e);
                if (what?.kind !== "new" || what.item.type !== "song") return;
                e.preventDefault();
                const id = what.item.songId;
                if (!c.songIds.includes(id))
                  onSaveCollection({ ...c, songIds: [...c.songIds, id] });
              }}
            >
              <Button
                type="button"
                variant="ghost"
                className={FILTER_BUTTON}
                aria-pressed={isOn({ kind: "collection", id: c.id })}
                onClick={() => setFilter({ kind: "collection", id: c.id })}
              >
                <ListMusic {...ICON} aria-hidden />{" "}
                <span data-slot="filter-name" className={FILTER_NAME}>
                  {c.title}
                </span>
                {/* the menu's button takes its place under the pointer or with focus */}
                <span
                  data-slot="filter-count"
                  className={cn(
                    FILTER_COUNT,
                    "group-hover/filter:invisible group-focus-within/filter:invisible",
                  )}
                >
                  {c.songIds.filter((id) => known.has(id)).length}
                </span>
              </Button>
              <Menu
                label={`Actions for ${c.title}`}
                align="end"
                className="absolute right-0.5"
                triggerClassName={cn(
                  "w-6 h-6 opacity-0 bg-surface-2 bg-position-[initial]",
                  "group-hover/filter:opacity-100 group-focus-within/filter:opacity-100",
                  "aria-expanded:opacity-100",
                )}
                trigger={<Ellipsis {...ICON} aria-hidden />}
                entries={[
                  { label: "Rename", icon: Pencil, onSelect: () => setEditing(c.id) },
                  "separator",
                  {
                    label: "Delete",
                    icon: Trash2,
                    danger: true,
                    onSelect: () => {
                      if (
                        confirm(
                          `Delete the collection "${c.title}"? Its songs stay in the library.`,
                        )
                      ) {
                        onDeleteCollection(c);
                        if (isOn({ kind: "collection", id: c.id })) setFilter({ kind: "all" });
                      }
                    },
                  },
                ]}
              />
            </li>
          ),
        )}
        {editing === "new" && (
          <li>
            <NameInput initial="" label="Collection name" onDone={create} />
          </li>
        )}
        {sorted.length === 0 && editing !== "new" && (
          <li className="py-1 px-2 text-fg-subtle text-xs leading-[1.4]">
            Group songs for a season or a team: Christmas, Youth, Communion.
          </li>
        )}
      </ul>
      {tags.length > 0 && (
        <>
          <div className={FILTER_HEAD}>
            <span>Tags</span>
          </div>
          <ul className={FILTER_LIST}>
            {tags.map(({ tag, n }) => (
              <li key={tag} className={FILTER_ITEM}>
                <Button
                  type="button"
                  variant="ghost"
                  className={FILTER_BUTTON}
                  aria-pressed={isOn({ kind: "tag", tag })}
                  onClick={() => setFilter({ kind: "tag", tag })}
                >
                  <Tag {...ICON} aria-hidden />{" "}
                  <span data-slot="filter-name" className={FILTER_NAME}>
                    {tag}
                  </span>{" "}
                  <span data-slot="filter-count" className={FILTER_COUNT}>
                    {n}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
