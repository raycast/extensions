import { getSelectedFinderItems, showToast, Toast } from "@raycast/api";
import { Effect } from "effect";
import { runTeak } from "./lib/api";
import {
  ensureCredentialsForNoViewCommand,
  isUploadableFile,
  saveFilesWithFeedback,
} from "./lib/capture";

export default function SaveFinderSelectionCommand() {
  return runTeak(
    Effect.gen(function* () {
      if (!(yield* ensureCredentialsForNoViewCommand)) {
        return;
      }

      const paths = yield* Effect.tryPromise(() =>
        getSelectedFinderItems(),
      ).pipe(
        Effect.map((items) => items.map((item) => item.path)),
        Effect.orElseSucceed(() => [] as string[]),
      );
      const files = paths.filter(isUploadableFile);
      if (files.length === 0) {
        yield* Effect.promise(() =>
          showToast({
            message:
              paths.length > 0
                ? "Folders and files over 100 MB can't be saved. Select files instead."
                : "Select one or more files in Finder, then run this command again.",
            style: Toast.Style.Failure,
            title: "No files selected",
          }),
        );
        return;
      }

      yield* saveFilesWithFeedback(files, "raycast_finder", {
        skipped: paths.length - files.length,
      });
    }),
    "silent",
  );
}
