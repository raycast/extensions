import { logger, redactString } from "@chrismessina/raycast-logger";
import { Clipboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export function errorMessage(error: unknown) {
  return redactString(error instanceof Error ? error.message : String(error));
}

/** A failure toast whose message and Copy Error text are the same redacted string. */
export function showFailure(title: string, error: unknown) {
  logger.error(title, error);
  const message = errorMessage(error);
  return showFailureToast(message, {
    title,
    primaryAction: {
      title: "Copy Error",
      onAction: async () => {
        await Clipboard.copy(message);
      },
    },
  });
}
