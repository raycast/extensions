import { Clipboard, showToast, Toast } from "@raycast/api";
import { Effect } from "effect";
import { runTeak } from "./lib/api";
import {
  ensureCredentialsForNoViewCommand,
  extractFirstHttpUrl,
  saveCardWithFeedback,
  saveFilesWithFeedback,
  toLocalPath,
  uploadRejection,
} from "./lib/capture";

export default function SaveClipboardCommand() {
  return runTeak(
    Effect.gen(function* () {
      if (!(yield* ensureCredentialsForNoViewCommand)) {
        return;
      }

      const clipboard = yield* Effect.promise(() => Clipboard.read());
      const copiedFile = clipboard.file ? toLocalPath(clipboard.file) : null;
      if (copiedFile) {
        const rejection = uploadRejection(copiedFile);
        if (rejection) {
          yield* Effect.promise(() =>
            showToast({
              message: rejection,
              style: Toast.Style.Failure,
              title: "Couldn't save the copied file",
            }),
          );
          return;
        }
        yield* saveFilesWithFeedback([copiedFile], "raycast_clipboard");
        return;
      }

      const clipboardText = clipboard.text.trim();

      if (!clipboardText) {
        yield* Effect.promise(() =>
          showToast({
            message:
              "Copy text, a URL, or any other content, then run this command again.",
            style: Toast.Style.Failure,
            title: "Clipboard is empty",
          }),
        );
        return;
      }

      const url = extractFirstHttpUrl(clipboardText);

      yield* saveCardWithFeedback(
        {
          content: clipboardText,
          source: "raycast_clipboard",
          url: url ?? undefined,
        },
        {
          loadingTitle: "Saving clipboard...",
        },
      );
    }),
    "silent",
  );
}
