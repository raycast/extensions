import { type LaunchProps, showToast, Toast } from "@raycast/api";
import { Effect } from "effect";
import { runTeak } from "./lib/api";
import {
  ensureCredentialsForNoViewCommand,
  parseCaptureExtras,
  saveCardWithFeedback,
} from "./lib/capture";

export default function SaveTextCommand(
  props: LaunchProps<{ arguments: Arguments.SaveText }>,
) {
  return runTeak(
    Effect.gen(function* () {
      if (!(yield* ensureCredentialsForNoViewCommand)) {
        return;
      }

      const fallbackText = props.fallbackText;
      const argumentContent = props.arguments?.content;
      const content = argumentContent ?? fallbackText ?? "";

      if (!content.trim()) {
        yield* Effect.promise(() =>
          showToast({
            message: "Type or dictate text to save, then retry.",
            style: Toast.Style.Failure,
            title: "Nothing to save",
          }),
        );
        return;
      }

      yield* saveCardWithFeedback(
        {
          content,
          source: fallbackText ? "raycast_fallback" : "raycast_save_text",
          ...parseCaptureExtras({
            notes: props.arguments?.note,
            tags: props.arguments?.tags,
          }),
        },
        {
          loadingTitle: "Saving to Teak...",
        },
      );
    }),
    "silent",
  );
}
