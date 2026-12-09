import { Clipboard, closeMainWindow, getPreferenceValues, LocalStorage, popToRoot, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "path";
import { getDownloadsByLatestOrderAsync, hasAccessToDownloadsFolder } from "./utils";

const STATE_KEY = "pasteSequentiallyState";

type SequenceState = {
  pastedPaths: string[];
  lastPastedAt: number;
};

async function loadState(resetAfterMs: number): Promise<SequenceState> {
  const raw = await LocalStorage.getItem<string>(STATE_KEY);
  if (!raw) return { pastedPaths: [], lastPastedAt: 0 };

  try {
    const state = JSON.parse(raw) as SequenceState;
    // Start a fresh sequence once the user has been idle long enough
    if (resetAfterMs > 0 && Date.now() - state.lastPastedAt > resetAfterMs) {
      return { pastedPaths: [], lastPastedAt: 0 };
    }
    return state;
  } catch {
    return { pastedPaths: [], lastPastedAt: 0 };
  }
}

export default async function main() {
  if (!hasAccessToDownloadsFolder()) {
    await showHUD("No permission to access the downloads folder");
    return;
  }

  const { pasteSequenceResetSeconds } = getPreferenceValues<Preferences.PasteDownloadsSequentially>();
  const resetAfterMs = Number(pasteSequenceResetSeconds ?? "60") * 1000;

  let downloads;
  try {
    // Folders are skipped: only files are pasted in the sequence
    downloads = (await getDownloadsByLatestOrderAsync()).filter((download) => !download.isDirectory);
  } catch (error) {
    await showFailureToast(error, { title: "Could not get downloads" });
    return;
  }

  if (downloads.length === 0) {
    await showHUD("No downloaded files found");
    return;
  }

  let state;
  try {
    state = await loadState(resetAfterMs);
  } catch (error) {
    await showFailureToast(error, { title: "Could not load paste sequence" });
    return;
  }

  const pasted = new Set(state.pastedPaths);
  // The newest download not yet pasted in this sequence. A file downloaded mid-sequence is picked up next.
  let nextIndex = downloads.findIndex((download) => !pasted.has(download.path));
  let previousPaths = state.pastedPaths;

  // Every file has been pasted: start over from the latest one in this same run
  if (nextIndex === -1) {
    nextIndex = 0;
    previousPaths = [];
  }

  const download = downloads[nextIndex];

  try {
    await Clipboard.paste({ file: download.path });
  } catch (error) {
    await showFailureToast(error, { title: "Could not paste download" });
    return;
  }

  // Drop paths that no longer exist so the stored list does not grow without bound
  const existing = new Set(downloads.map((d) => d.path));
  const pastedPaths = [...previousPaths.filter((p) => existing.has(p)), download.path];

  try {
    await LocalStorage.setItem(STATE_KEY, JSON.stringify({ pastedPaths, lastPastedAt: Date.now() }));
  } catch (error) {
    // The paste itself worked, but the next run would repeat this file
    await showFailureToast(error, { title: `Pasted ${basename(download.path)}, but could not save progress` });
    return;
  }

  await closeMainWindow();
  await showHUD(`Pasted ${pastedPaths.length} of ${downloads.length}: ${basename(download.path)}`);
  await popToRoot();
}
