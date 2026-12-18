import { LocalStorage } from "@raycast/api";
import { useLocalStorage, usePromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { defaults, RingSettings } from "./provider-rings";

const key = "provider-usage";

export function saveSettings(settings: RingSettings) {
  return LocalStorage.setItem(key, JSON.stringify(settings));
}

// The configuration command can save while the widget is mounted. useLocalStorage
// doesn't expose revalidation, so refresh the stored value with usePromise.
async function refreshSettings(): Promise<RingSettings> {
  const saved = await LocalStorage.getItem<string>(key);
  if (saved) return { ...defaults, ...JSON.parse(saved) };
  // Prefer Twin Rings because the unified widget retains its ID.
  const twin = await LocalStorage.getItem<string>("rings/rings");
  const legacy = twin ?? (await LocalStorage.getItem<string>("rings/nested"));
  return legacy ? { ...defaults, ...JSON.parse(legacy), style: twin ? "rings" : "nested" } : defaults;
}

export function useRingSettings(watch = false) {
  const { value, isLoading } = useLocalStorage<RingSettings>(key);
  const { data, error, revalidate } = usePromise(refreshSettings, [], { execute: !isLoading && !value });
  useEffect(() => {
    if (!watch) return;
    const timer = setInterval(revalidate, 4000);
    return () => clearInterval(timer);
  }, [watch, revalidate]);
  return useMemo(() => {
    if (data) return data;
    if (value) return { ...defaults, ...value };
    return error ? defaults : undefined;
  }, [data, value, error]);
}
