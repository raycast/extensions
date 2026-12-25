import { launchCommand, LaunchType, LocalStorage } from "@raycast/api";

/**
 * Currencies listed in the menu bar menu, chosen from Convert Currency
 * ("Add to Menu Bar" / "Remove from Menu Bar") and kept in LocalStorage.
 */
const STORAGE_KEY = "menuCurrencies";

/** Used until the list has been changed once. */
export const DEFAULT_MENU_CURRENCIES = ["USD", "GBP", "AUD"];
export const MAX_MENU_CURRENCIES = 6;

export async function readMenuCurrencies(): Promise<string[]> {
  const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (stored === undefined) return DEFAULT_MENU_CURRENCIES;
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

export async function writeMenuCurrencies(codes: string[]): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(codes));
  // Redraw the menu bar now rather than at its next interval.
  try {
    await launchCommand({ name: "menu-bar-rate", type: LaunchType.Background });
  } catch {
    // Menu bar command disabled: nothing to refresh.
  }
}
