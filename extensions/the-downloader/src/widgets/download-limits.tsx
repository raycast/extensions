import { Action, ActionPanel, Color, Icon, Widget, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { getVideoExtras } from "../lib/config.js";
import { settleOnStart } from "../lib/jobs/env.js";
import { limitLines } from "../lib/limits.js";
import { youTubeBudget } from "../lib/rate-limit.js";
import { openCommand } from "../lib/command-actions.js";
import { WidgetStat, limitStats } from "../lib/widget-stats.js";

// While the card is on screen it follows downloads made in the other commands:
// they keep their count in LocalStorage, which is cheap to read. No site is asked.
const REFRESH_MS = 15_000;

const TONE_COLOR: Record<NonNullable<WidgetStat["tone"]>, Color> = { warn: Color.Yellow, full: Color.Red };

export default function DownloadLimits() {
  // Downloads that finished while Raycast was closed are counted first, once, so the card shows them from the start.
  const settling = useRef<Promise<void>>(undefined);
  const {
    data: stats,
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async () => {
      settling.current ??= settleOnStart();
      await settling.current;
      return limitStats(await youTubeBudget({ cookiesFromBrowser: getVideoExtras().cookiesFromBrowser }), limitLines());
    },
    [],
    { onError: console.error },
  );

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Change Limits in Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action title="Open Check Tools" icon={Icon.Hammer} onAction={() => openCommand("doctor")} />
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
