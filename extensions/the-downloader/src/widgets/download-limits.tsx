import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { getVideoExtras } from "../lib/config.js";
import { limitLines } from "../lib/limits.js";
import { youTubeBudget } from "../lib/rate-limit.js";
import { WidgetStat, limitStats } from "../lib/widget-stats.js";

// While the card is on screen it follows downloads made in the other commands:
// they keep their count in LocalStorage, which is cheap to read. No site is asked.
const REFRESH_MS = 15_000;

const TONE_COLOR: Record<NonNullable<WidgetStat["tone"]>, Color> = { warn: Color.Yellow, full: Color.Red };

export default function DownloadLimits() {
  const {
    data: stats,
    isLoading,
    error,
    revalidate,
  } = usePromise(async () =>
    limitStats(await youTubeBudget({ cookiesFromBrowser: getVideoExtras().cookiesFromBrowser }), limitLines()),
  );

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading && !stats}
      actions={
        <ActionPanel>
          <Action title="Change Limits in Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action
            title="Open Check Tools"
            icon={Icon.Hammer}
            onAction={() => launchCommand({ name: "doctor", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {(stats ?? []).map((stat) => (
        <Widget.Stats.Item
          key={stat.id}
          id={stat.id}
          title={stat.title}
          value={stat.value}
          fraction={stat.fraction}
          color={stat.tone ? TONE_COLOR[stat.tone] : undefined}
          tooltip={stat.tooltip}
        />
      ))}
      <Widget.EmptyState title="Couldn't read the limits" subtitle={error?.message} />
    </Widget.Stats>
  );
}
