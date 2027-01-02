import { LaunchProps, showToast, Toast } from "@raycast/api";
import { DURATION_HINT, parseSeconds, startCleanWithFeedback } from "./lib/engine";

export default async function Command(props: LaunchProps<{ arguments: Arguments.StartWipedown }>) {
  const { seconds, theme } = props.arguments;
  const parsed = parseSeconds(seconds);
  // A duration that was typed but can't be read never falls back to the default: nothing locks.
  if (seconds?.trim() && (parsed === undefined || parsed < 5 || parsed > 1800)) {
    await showToast({ style: Toast.Style.Failure, title: "Invalid duration", message: DURATION_HINT });
    return;
  }
  await startCleanWithFeedback({ seconds: parsed, theme: theme || undefined });
}
