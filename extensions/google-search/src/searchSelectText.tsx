import { Clipboard, closeMainWindow, getPreferenceValues, getSelectedText, open, popToRoot } from "@raycast/api";
import { addToHistory } from "./utils/history";
import { getSearchRow } from "./utils/resultUtils";
import { showErrorToast } from "./utils/showErrorToast";
import { DEFAULT_MODE } from "./utils/types";

export default async function Command() {
  const { useClipboardFallback } = getPreferenceValues<Preferences.SearchSelectText>();

  let row;
  try {
    row = getSearchRow(await readSearchText(useClipboardFallback));
  } catch (error) {
    await showErrorToast("No text available", error);
    return;
  }
  if (!row) {
    return;
  }

  try {
    await open(row.url);
  } catch (error) {
    await showErrorToast("Could not open the browser", error);
    return;
  }
  await closeMainWindow();
  await popToRoot({ clearSearchBar: true });

  try {
    await addToHistory(row, DEFAULT_MODE);
  } catch (error) {
    await showErrorToast("Could not save to history", error);
  }
}

async function readSearchText(useClipboardFallback: boolean): Promise<string> {
  let text = "";
  let selectionError: unknown;
  try {
    text = (await getSelectedText()).trim();
  } catch (error) {
    selectionError = error;
  }

  if (!text && useClipboardFallback) {
    text = (await Clipboard.readText())?.trim() ?? "";
    if (!text) {
      throw new Error("No text selected, and the clipboard has no text");
    }
  }

  if (!text) {
    throw new Error(
      selectionError instanceof Error ? `No text selected: ${selectionError.message}` : "No text selected",
    );
  }
  return text;
}
