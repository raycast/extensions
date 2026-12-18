// The machine the Live Stats widget shows, picked in the Dashboard. In LocalStorage, which every command and widget shares.
import { LocalStorage } from "@raycast/api";
import { parseMachines } from "../remote/target";

const KEY = "widget-machine";
export type WidgetMachine = { id: string; name: string };
export const THIS_MAC: WidgetMachine = { id: "local", name: "This Mac" };

/** This Mac unless another was picked, and again This Mac once the picked one is removed. */
export async function widgetMachine(): Promise<WidgetMachine> {
  try {
    const id = await LocalStorage.getItem<string>(KEY);
    if (!id || id === THIS_MAC.id) return THIS_MAC;
    const saved = parseMachines(await LocalStorage.getItem<string>("machines")).find((m) => m.id === id);
    return saved ? { id: saved.id, name: saved.name } : THIS_MAC;
  } catch {
    return THIS_MAC;
  }
}

/** Throws when it could not be saved, so the caller can say so. */
export const setWidgetMachine = (id: string) =>
  id === THIS_MAC.id ? LocalStorage.removeItem(KEY) : LocalStorage.setItem(KEY, id);
