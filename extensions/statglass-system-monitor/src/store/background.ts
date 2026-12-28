// Whether the background check may run. Kept in LocalStorage, which every command of the extension shares.
import { LocalStorage } from "@raycast/api";

const KEY = "background-check";

/** Off only after the user turned it off. Never having run is not "off". */
export const isBackgroundOff = async () => (await LocalStorage.getItem<string>(KEY).catch(() => undefined)) === "off";

/** Throws when it could not be saved, so the caller can say so. */
export const setBackground = (on: boolean) => LocalStorage.setItem(KEY, on ? "on" : "off");
