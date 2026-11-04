// Panel sizes the operator can drag, remembered between sessions.

export interface Layout {
  /** Width of the schedule column, px. */
  schedule: number;
  /** Share of the height for Preview and Live; the library gets the rest. */
  top: number;
  /** The schedule panel's History: open or not, and its share of the panel's height. */
  history: boolean;
  historyShare: number;
}
export const LAYOUT_KEY = "presenter.layout";
export function loadLayout(): Layout {
  try {
    return {
      schedule: 248,
      top: 0.58,
      history: false,
      historyShare: 0.5,
      ...JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}"),
    };
  } catch {
    return { schedule: 248, top: 0.58, history: false, historyShare: 0.5 };
  }
}
