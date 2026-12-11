import type { LaunchProps } from "@raycast/api";
import { SubredditFeedView } from "./components/SubredditFeedView";

export default function BrowseFeedCommand(props: LaunchProps) {
  return <SubredditFeedView initialFallbackText={props.fallbackText} />;
}
