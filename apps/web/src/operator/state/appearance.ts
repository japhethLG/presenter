// Light or dark (Settings → Appearance): the operator window's choice, or the
// computer's when it is "system". The output and stage display don't change.
import { device, type DeviceSettings } from "../../shared/data/store.ts";

const lightQuery = matchMedia("(prefers-color-scheme: light)");

export function applyAppearance(choice: DeviceSettings["appearance"] = device().appearance) {
  const light = choice === "light" || (choice === "system" && lightQuery.matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
}

/** Sets the theme now, and again whenever the computer switches (for "system"). */
export function followAppearance() {
  applyAppearance();
  lightQuery.addEventListener("change", () => applyAppearance());
}
