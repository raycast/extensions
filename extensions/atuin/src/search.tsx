import { LaunchProps } from "@raycast/api";
import { SearchHistory, SearchLaunch } from "./components/SearchHistory";

/**
 * Deeplinks and other extensions can start a search with
 * `context`: `{ query, cwd, exit: "all" | "success" | "failure", showDetail }`.
 */
export default function Command(props: LaunchProps<{ launchContext?: SearchLaunch }>) {
  const launch = { ...props.launchContext };
  if (!launch.query && props.fallbackText) launch.query = props.fallbackText;
  return <SearchHistory launch={launch} />;
}
