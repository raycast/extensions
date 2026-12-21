import { Widget } from "@raycast/api";
import { useUsageWidget } from "../components/WidgetParts";
import { formatCost, formatTokens } from "../utils/data-formatter";
import { getLocalUsage } from "../utils/local-report";

const loadBlock = async () => (await getLocalUsage()).blocks.find((block) => block.isActive) ?? null;

/** Claude Code's running five-hour session, with its progress where a track's would be. */
export default function CurrentSession() {
  const { data, isLoading, emptyState, actions } = useUsageWidget(loadBlock);
  const now = Date.now();
  const start = data ? Date.parse(data.startTime) : 0;
  const end = data ? Date.parse(data.endTime) : 0;
  return (
    <Widget.Media
      isLoading={isLoading}
      actions={actions}
      media={
        data && end > now
          ? {
              title: "Claude Code Session",
              artist: `${formatCost(data.costUSD)} est. · ${formatTokens(data.totalTokens)} tokens`,
              // Opaque, as Raycast's placeholder shows through a transparent logo.
              artwork: "claude-session.svg",
              duration: (end - start) / 1000,
              position: Math.max(0, (now - start) / 1000),
              observedAt: now,
              isPlaying: true,
            }
          : undefined
      }
    >
      {emptyState("No Session Running", "Starts with your next Claude Code message")}
    </Widget.Media>
  );
}
