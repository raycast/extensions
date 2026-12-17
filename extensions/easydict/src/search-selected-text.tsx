/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { getSelectedText, launchCommand, LaunchType, showHUD } from "@raycast/api";

import { getLastQuery } from "@/features/search/lastQuery";
import { createSearchLaunchContext } from "@/features/search/launchContext";
import { logError, logTrace } from "@/shared/logger";

/**
 * Reads the selection before Raycast's window takes focus, then opens Search Word with it.
 *
 * Launching Search Word anew replaces a still-open search, which re-invoking Search Word itself only brings back.
 * Without a selection, the last search is reopened, usually from the query cache.
 */
export default async function command() {
  const selectedText = await getSelectedText()
    .then((text) => text.trim())
    .catch((error) => {
      logError("SearchSelectedText", `getSelectedText error: ${error}`);
      return "";
    });
  logTrace("SearchSelectedText", `selected text length: ${selectedText.length}`);

  try {
    const context = createSearchLaunchContext(selectedText ? { text: selectedText } : (getLastQuery() ?? { text: "" }));
    await launchCommand({
      name: "easydict",
      type: LaunchType.UserInitiated,
      context,
    });
  } catch (error) {
    logError("SearchSelectedText", `launch easydict error: ${error}`);
    await showHUD("⚠️ Failed to query Easy Dictionary");
  }
}
