import { LaunchProps } from "@raycast/api";
import { BatchView } from "./views/batch-view.js";

// Download and Fast Download open this command with a link to list (a numbered range), as if it had been pasted.
export default function Command(props: LaunchProps) {
  const context = props.launchContext as { text?: unknown } | undefined;
  const text = typeof context?.text === "string" ? context.text.slice(0, 4000) : "";
  return <BatchView initialText={text} />;
}
