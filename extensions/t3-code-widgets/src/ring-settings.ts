import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { defaults, RingSettings } from "./provider-rings";

const key = "provider-usage";

export function saveSettings(settings: RingSettings) {
  return LocalStorage.setItem(key, JSON.stringify(settings));
}

// Prefer the old Twin Rings settings because the unified card retains its ID.
// Leave both legacy records intact, even after saving the new settings.
async function readSettings(): Promise<RingSettings> {
  const saved = await LocalStorage.getItem<string>(key);
  if (saved) return { ...defaults, ...JSON.parse(saved) };
  const twin = await LocalStorage.getItem<string>("rings/rings");
  const legacy = twin ?? (await LocalStorage.getItem<string>("rings/nested"));
  return legacy ? { ...defaults, ...JSON.parse(legacy), style: twin ? "rings" : "nested" } : defaults;
}

export function useRingSettings(watch = false) {
  const [settings, setSettings] = useState<RingSettings>();
  useEffect(() => {
    let stopped = false;
    let timer: NodeJS.Timeout | undefined;
    let previous: string | undefined;
    async function load() {
      try {
        const next = await readSettings();
        const serialized = JSON.stringify(next);
        if (!stopped && serialized !== previous) {
          setSettings(next);
          previous = serialized;
        }
      } catch {
        if (!stopped && !previous) setSettings(defaults);
      }
      // The configuration command can save while a widget is still mounted.
      if (!stopped && watch) timer = setTimeout(load, 4000);
    }
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [watch]);
  return settings;
}
