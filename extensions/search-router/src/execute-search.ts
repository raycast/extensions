import { closeMainWindow, open, PopToRootType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { SearchEngine } from "./types";
import { isValidUrl } from "./utils";

export async function safeOpenUrl(url: string): Promise<void> {
  if (!isValidUrl(url)) {
    throw new Error(`Invalid URL: ${url}`);
  }
  return open(url);
}

export async function executeSearch(searchEngine: SearchEngine, rawQuery: string): Promise<void> {
  try {
    const trimmedQuery = rawQuery.trim();

    const urls = searchEngine.urls?.length ? searchEngine.urls : [searchEngine.u];
    const targets = trimmedQuery
      ? urls.map((url) => url.replace("{{{s}}}", encodeURIComponent(trimmedQuery).replace(/%2F/g, "/")))
      : urls.filter((url) => searchEngine.isCustom && !url.includes("{{{s}}}"));

    // A bare trigger for a template-only engine still opens its home page.
    if (!targets.length) targets.push(new URL(searchEngine.u).origin);
    for (const target of targets) await safeOpenUrl(target);

    if (targets.length > 1) {
      await showHUD(`Opened ${targets.length} tabs${trimmedQuery ? ` · ${trimmedQuery}` : ""}`, {
        popToRootType: PopToRootType.Immediate,
      });
      return;
    }

    await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  } catch (error) {
    await showFailureToast(error);
  }
}
