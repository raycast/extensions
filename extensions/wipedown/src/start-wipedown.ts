import { LaunchProps } from "@raycast/api";
import { parseSeconds, startCleanWithFeedback } from "./lib/engine";

export default async function Command(props: LaunchProps<{ arguments: Arguments.StartWipedown }>) {
  const { seconds, theme } = props.arguments;
  await startCleanWithFeedback({ seconds: parseSeconds(seconds), theme: theme || undefined });
}
