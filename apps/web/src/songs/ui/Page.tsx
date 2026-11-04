import type { CSSProperties, ReactNode } from "react";

/** The page's column: phone width, centred, clear of the phone's home bar. */
export function Page({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  return (
    <main
      className="mx-auto max-w-[720px] px-4 pb-[calc(32px+env(safe-area-inset-bottom))]"
      style={style}
    >
      {children}
    </main>
  );
}

/** The bar at the top of a song or a form, kept in sight as the page scrolls. */
export function TopBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky top-0 z-2 flex items-center gap-2 bg-bg pt-[calc(10px+env(safe-area-inset-top))] pb-2.5">
      {children}
    </div>
  );
}

/** "‹ Songs" or "‹ Back" in the top bar. */
export function BackButton({ onClick, children }: { onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="inline-flex h-9 items-center gap-1 rounded-lg border-none bg-transparent py-0 pr-2.5 pl-1.5 text-accent text-body"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** What the page shows instead of songs: loading, none, none found. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3 py-10 text-center text-fg-muted">{children}</p>;
}

/** A warning under the header: offline, or a song that's gone. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p
      className="mt-1 mb-2.5 rounded-lg bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] px-3 py-2 text-meta text-warn"
      role="status"
    >
      {children}
    </p>
  );
}
