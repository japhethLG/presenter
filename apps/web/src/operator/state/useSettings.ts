// The library's settings (the default themes and Bible, the logo, Live's tabs…), as they sync.
import { useState } from "react";
import {
  saveSettings as storeSettings,
  settings as loadSettings,
  type Settings,
} from "../../shared/data/store.ts";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const saveSettings = (next: Settings) => {
    setSettings(next);
    storeSettings(next);
  };
  return { settings, setSettings, saveSettings };
}
