import type { Database, SqlValue } from "sql.js";

export type Row = Record<string, SqlValue>;

// EasyWorship's text columns use the collation UTF8_U_CI, which only the app
// registers. Comparing or sorting those columns in SQL fails, so queries here
// select plainly and the callers sort and filter in JavaScript.
export function rows(db: Database, sql: string, params: SqlValue[] = []): Row[] {
  const stmt = db.prepare(sql, params);
  const out: Row[] = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

export const str = (v: SqlValue | undefined): string =>
  v == null
    ? ""
    : typeof v === "string"
      ? v
      : v instanceof Uint8Array
        ? new TextDecoder().decode(v)
        : String(v);

export const num = (v: SqlValue | undefined): number =>
  typeof v === "number" ? v : Number(v ?? 0);

export const bytes = (v: SqlValue | undefined): Uint8Array =>
  v instanceof Uint8Array ? v : new TextEncoder().encode(str(v));

/** Delphi TColor (0x00BBGGRR) to CSS `#rrggbb`. */
export function tcolor(value: number): string {
  const r = value & 0xff,
    g = (value >> 8) & 0xff,
    b = (value >> 16) & 0xff;
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
