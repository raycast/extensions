import { Clipboard, getFrontmostApplication, getSelectedFinderItems } from "@raycast/api";
import {
  automationSettingsURL,
  FinderAccessError,
  hasSelectionChanged,
  resolveSelection,
  type SelectionSources,
} from "./resolve-selection.ts";
import type { Selection } from "./videos.ts";

export { automationSettingsURL, FinderAccessError };

const raycastSources: SelectionSources = {
  getFinderItems: () => getSelectedFinderItems(),
  getFrontmostBundleId: async () => (await getFrontmostApplication()).bundleId,
  readClipboardFile: async () => (await Clipboard.read()).file,
};

/** The files selected in Finder. If there are none, a video copied to the clipboard. */
export async function readSelection(): Promise<Selection> {
  return resolveSelection(raycastSources);
}

/** Whether the Finder selection or copied video has changed since `selection` was read. */
export async function hasChanged(selection: Selection): Promise<boolean> {
  return hasSelectionChanged(selection, raycastSources);
}
