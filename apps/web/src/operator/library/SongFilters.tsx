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
import { ICON, IconButton, Menu } from "../../shared/ui/index.ts";
import type { LibraryProps } from "./types.ts";
import { tagsOf } from "./text.ts";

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
    <input
      className="name-input"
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
    <nav className="song-filters" aria-label="Song filters">
      <button
        type="button"
        className="filter-button"
        aria-pressed={isOn({ kind: "all" })}
        onClick={() => setFilter({ kind: "all" })}
      >
        <LibraryIcon {...ICON} aria-hidden /> <span className="filter-name">All songs</span>{" "}
        <span className="filter-count">{songs.length}</span>
      </button>
      <div className="filter-head">
        <span>Collections</span>
        <IconButton icon={Plus} label="New collection" onClick={() => setEditing("new")} />
      </div>
      <ul className="filter-list">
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
              className="filter-item"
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
              <button
                type="button"
                className="filter-button"
                aria-pressed={isOn({ kind: "collection", id: c.id })}
                onClick={() => setFilter({ kind: "collection", id: c.id })}
              >
                <ListMusic {...ICON} aria-hidden /> <span className="filter-name">{c.title}</span>
                <span className="filter-count">
                  {c.songIds.filter((id) => known.has(id)).length}
                </span>
              </button>
              <Menu
                label={`Actions for ${c.title}`}
                align="end"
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
          <li className="filter-hint">
            Group songs for a season or a team: Christmas, Youth, Communion.
          </li>
        )}
      </ul>
      {tags.length > 0 && (
        <>
          <div className="filter-head">
            <span>Tags</span>
          </div>
          <ul className="filter-list">
            {tags.map(({ tag, n }) => (
              <li key={tag} className="filter-item">
                <button
                  type="button"
                  className="filter-button"
                  aria-pressed={isOn({ kind: "tag", tag })}
                  onClick={() => setFilter({ kind: "tag", tag })}
                >
                  <Tag {...ICON} aria-hidden /> <span className="filter-name">{tag}</span>{" "}
                  <span className="filter-count">{n}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
