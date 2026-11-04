import type { RemoteItem, RemoteState } from "@ewport/protocol";
import type { Run } from "./parts.ts";
import { ItemRow, typeIcon } from "./ItemRow.tsx";

export function SchedulePanel({
  s,
  run,
  takeLive,
}: {
  s: RemoteState;
  run: Run;
  takeLive(item: RemoteItem): void;
}) {
  return (
    <section className="panel schedule" aria-label="Schedule">
      <header className="panel-head">
        <span className="badge">Schedule</span>
        <span className="title">{s.schedule.title}</span>
        <span className="count">{s.schedule.items.length}</span>
      </header>
      {s.schedule.items.length ? (
        <ul className="list">
          {s.schedule.items.map((x) => (
            <ItemRow
              key={x.id}
              icon={typeIcon(x.type, x.title)}
              title={x.title}
              live={s.live?.itemId === x.id}
              previewing={s.preview?.itemId === x.id}
              onPreview={() => run({ cmd: "preview", item: { schedule: x.id } })}
              onLive={() => takeLive({ schedule: x.id })}
            />
          ))}
        </ul>
      ) : (
        <p className="empty">The schedule is empty.</p>
      )}
    </section>
  );
}
