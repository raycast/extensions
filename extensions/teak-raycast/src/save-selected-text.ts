import { getSelectedText, showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import { runTeak } from "./lib/api";
import {
  ensureCredentialsForNoViewCommand,
  extractFirstHttpUrl,
  saveCardWithFeedback,
} from "./lib/capture";

export default function SaveSelectedTextCommand() {
  return runTeak(
    Effect.gen(function* () {
      if (!(yield* ensureCredentialsForNoViewCommand)) {
        return;
      }

      const selection = yield* Effect.result(
        Effect.tryPromise(() => getSelectedText()),
      );
      if (Result.isFailure(selection)) {
        yield* Effect.promise(() =>
          showToast({
            message:
              "Highlight text in any app, then run this command again. Some apps do not expose their selection to macOS.",
            style: Toast.Style.Failure,
            title: "Nothing selected",
          }),
        );
        return;
      }

      const selectedText = selection.success.trim();
      if (!selectedText) {
        yield* Effect.promise(() =>
          showToast({
            message: "Highlight some text, then run this command again.",
            style: Toast.Style.Failure,
            title: "Selection is empty",
          }),
        );
        return;
      }

      const url = extractFirstHttpUrl(selectedText);

      yield* saveCardWithFeedback(
        {
          content: selectedText,
          source: "raycast_selected_text",
          url: url ?? undefined,
        },
        {
          loadingTitle: "Saving selection...",
        },
      );
    }),
    "silent",
  );
}
