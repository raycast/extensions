import { Clipboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { extractColors, fillFromClipboard, resolveSlots } from "./extract";
import { getPreferences } from "./settings";

/** Reads the two newest clipboard entries and returns the colors in them, oldest first. */
async function readClipboardColors(): Promise<string[]> {
  const read = (offset: number) => Clipboard.readText({ offset }).catch(() => undefined);
  const [newest, previous] = await Promise.all([read(0), read(1)]);
  return [...extractColors(previous), ...extractColors(newest)].slice(-2);
}

/**
 * The text and background colors for a pair command: picked or typed colors first,
 * then the clipboard fills only the empty slots.
 */
export function useColorPair(foreground?: string, background?: string) {
  const { useClipboard } = getPreferences();
  const given = resolveSlots(foreground, background);
  const needsClipboard = useClipboard && !(given.foreground && given.background);
  const { data: clipboard, isLoading } = usePromise(readClipboardColors, [], { execute: needsClipboard });
  const colors = needsClipboard ? fillFromClipboard(given, clipboard ?? []) : given;
  return { isLoading: needsClipboard && isLoading, ...colors };
}
