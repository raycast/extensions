import { BrowserExtension, environment, showToast, Toast } from "@raycast/api";
import { Effect } from "effect";
import { runTeak } from "./lib/api";
import {
  ensureCredentialsForNoViewCommand,
  saveCardWithFeedback,
} from "./lib/capture";

import { isHttpUrl } from "./lib/cardDetailModel";
export default function SaveCurrentBrowserTabCommand() {
  return runTeak(
    Effect.gen(function* () {
      if (!(yield* ensureCredentialsForNoViewCommand)) {
        return;
      }

      if (!environment.canAccess(BrowserExtension)) {
        yield* Effect.promise(() =>
          showToast({
            message:
              "Install or enable the Raycast Browser Extension, then retry.",
            style: Toast.Style.Failure,
            title: "Browser Extension unavailable",
          }),
        );
        return;
      }

      const tabs = yield* Effect.promise(() => BrowserExtension.getTabs());
      const activeTab = tabs.find((tab) => tab.active && isHttpUrl(tab.url));

      if (!activeTab) {
        yield* Effect.promise(() =>
          showToast({
            message: "Focus a browser tab with an http(s) URL, then retry.",
            style: Toast.Style.Failure,
            title: "No active browser tab found",
          }),
        );
        return;
      }

      yield* saveCardWithFeedback(
        {
          content: activeTab.url,
          source: "raycast_browser_tab",
          url: activeTab.url,
        },
        {
          loadingTitle: "Saving current tab...",
        },
      );
    }),
    "silent",
  );
}
