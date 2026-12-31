import { LaunchProps } from "@raycast/api";
import { FollowedChannels } from "./views/follow-view.js";

// Download and Fast Download open this command with the link of a channel to follow.
export default function Command(props: LaunchProps) {
  const context = props.launchContext as { url?: unknown; whole?: unknown } | undefined;
  const url = typeof context?.url === "string" ? context.url.slice(0, 4000) : undefined;
  return <FollowedChannels initialUrl={url} whole={context?.whole === true} />;
}
