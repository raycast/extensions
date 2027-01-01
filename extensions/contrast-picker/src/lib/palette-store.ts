import { LocalStorage } from "@raycast/api";

const KEY = "matrix-colors";

/** The last palette that Palette Matrix showed. */
export async function loadPalette(): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export async function savePalette(colors: string[]): Promise<void> {
  await LocalStorage.setItem(KEY, JSON.stringify(colors));
}
