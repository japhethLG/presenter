import type { RemoteItem, RemoteState } from "@presenter/protocol";
import type { Run } from "./parts.ts";
import { ItemRow, typeIcon } from "./ItemRow.tsx";
import { Badge } from "./ui/Badge.tsx";
import { List, Panel, PanelHead, PanelTitle } from "./ui/Panel.tsx";
import { COUNT, EMPTY } from "./ui/text.ts";

export function SchedulePanel({
  s,
  run,
  takeLive,
  className,
}: {
  s: RemoteState;
  run: Run;
  takeLive(item: RemoteItem): void;
  className?: string;
}) {
  return (
    <Panel className={className} aria-label="Schedule">
      <PanelHead>
        <Badge>Schedule</Badge>
        <PanelTitle>{s.schedule.title}</PanelTitle>
        <span className={COUNT}>{s.schedule.items.length}</span>
      </PanelHead>
      {s.schedule.items.length ? (
        <List>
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
        </List>
      ) : (
        <p className={EMPTY}>The schedule is empty.</p>
      )}
    </Panel>
  );
}
