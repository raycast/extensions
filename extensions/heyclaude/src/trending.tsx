import { useState } from "react";
import type { LaunchProps } from "@raycast/api";
import Recent from "./recent-updates";
import { createDiscoveryCommand } from "./discovery-command";

const Trending = createDiscoveryCommand({
  kind: "trending",
  title: "Trending",
  emptyTitle: "No trending entries yet",
  emptyDescription:
    "Trending signals may be unavailable temporarily. Refresh or search the full registry.",
  searchPlaceholder: "Search trending HeyClaude resources...",
});

export default function Discover({
  launchContext,
}: LaunchProps<{ launchContext: { source?: string } }>) {
  const [source, setSource] = useState<"trending" | "recent">(
    launchContext?.source === "recent" ? "recent" : "trending",
  );
  const Feed = source === "recent" ? Recent : Trending;
  return <Feed onSourceChange={setSource} />;
}
