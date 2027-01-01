import { LocalStorage } from "@raycast/api";

// Search and the widget share the same opt-in list of local group library IDs.
const INCLUDED_GROUPS_KEY = "included_group_libraries";

export const getIncludedGroupLibraries = async (): Promise<number[]> => {
  const raw = await LocalStorage.getItem<string>(INCLUDED_GROUPS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter((n) => !Number.isNaN(n)) : [];
  } catch {
    return [];
  }
};

export const setIncludedGroupLibraries = async (ids: number[]): Promise<void> => {
  await LocalStorage.setItem(INCLUDED_GROUPS_KEY, JSON.stringify(ids));
};
