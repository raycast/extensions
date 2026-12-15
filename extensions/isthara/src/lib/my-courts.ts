import { LocalStorage } from "@raycast/api";

/** The food courts the user picked on first launch. Order Food shows these together by default. */
export const MY_COURTS_KEY = "myFoodCourts";

/** For AI tools, which can't use React hooks. Same JSON format as useLocalStorage writes. */
export async function readMyCourts(): Promise<string[]> {
  try {
    const raw = await LocalStorage.getItem<string>(MY_COURTS_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
