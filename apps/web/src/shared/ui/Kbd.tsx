import type { ReactNode } from "react";

/** How the platform writes the command key in a shortcut: ⌘S on a Mac, Ctrl+S elsewhere. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

/** A keyboard key, as shown next to an action. */
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;
