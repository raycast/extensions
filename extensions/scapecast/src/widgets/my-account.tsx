import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { formatNumber, formatShort } from "../lib/format";
import { toError } from "../lib/refresh-toast";
import { showResult } from "../lib/show-result";
import { useSingleFlight } from "../lib/single-flight";
import { skillName } from "../lib/skills";
import { getPlayer, getWeeklyGains, playerProfileUrl, weeklySummary } from "../lib/wom";

const MAX_TOTAL_LEVEL = 24 * 99;
const MAX_COMBAT_LEVEL = 126;

export default function MyAccountWidget() {
  const username = (getPreferenceValues<Preferences>().defaultUsername ?? "").trim();
  // Errors are shown on the card rather than as toasts.
  const player = usePromise(getPlayer, [username], { execute: username.length > 0, onError: () => undefined });
  const gains = usePromise(getWeeklyGains, [username], { execute: player.data != null, onError: () => undefined });

  useEffect(() => {
    if (!username) return;
    const timer = setInterval(
      () => {
        player.revalidate();
        gains.revalidate();
      },
      5 * 60 * 1000,
    );
    return () => clearInterval(timer);
  }, [username, player.revalidate, gains.revalidate]);

  const [reloadError, setReloadError] = useState<Error>();
  // A second Reload while one is running is ignored, so an older response can't replace a newer one.
  const reload = useSingleFlight(async () => {
    // Until the player has loaded, gains are left to their hook, which loads them once the player shows.
    const loadGains = player.data != null;
    const [playerResult, gainsResult] = await Promise.allSettled([
      getPlayer(username, true),
      loadGains ? getWeeklyGains(username, true) : undefined,
    ]);
    // Show what the reload fetched rather than fetching again, and keep the current data for a request that failed.
    if (playerResult.status === "fulfilled") player.mutate(...showResult(playerResult.value));
    if (loadGains && gainsResult.status === "fulfilled" && gainsResult.value) {
      gains.mutate(...showResult(gainsResult.value));
    }
    const failed = [playerResult, gainsResult].find((result) => result.status === "rejected");
    setReloadError(failed ? toError(failed.reason) : undefined);
  });

  const actions = (
    <ActionPanel>
      <Action
        title="Open in Look up Player"
        icon={Icon.Person}
        onAction={() =>
          launchCommand({ name: "lookup-player", type: LaunchType.UserInitiated, arguments: { username } })
        }
      />
      {username && (
        <Action.OpenInBrowser icon={Icon.Globe} title="Open on Wise Old Man" url={playerProfileUrl(username)} />
      )}
      {username && <Action title="Reload" icon={Icon.ArrowClockwise} onAction={reload} />}
      <Action title="Set Your Username" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  if (!username) {
    return (
      <Widget.Stats isLoading={false} actions={actions}>
        <Widget.EmptyState title="Set your username" subtitle="Add your RuneScape name in Scapecast's settings." />
      </Widget.Stats>
    );
  }

  const data = player.data?.latestSnapshot?.data;
  if (!player.data || !data) {
    return (
      <Widget.Stats isLoading={player.isLoading} actions={actions}>
        {!player.isLoading && (
          <Widget.EmptyState
            title={`Couldn't load ${username}`}
            subtitle={(reloadError ?? player.error)?.message ?? "Wise Old Man has no stats for this player yet."}
          />
        )}
      </Widget.Stats>
    );
  }

  const gainsFailed = gains.error != null && !gains.data;
  const gainsTooltip = gainsFailed ? "Couldn't load this week's gains from Wise Old Man." : undefined;
  const week = weeklySummary(gains.data);
  const topSkill = week.topSkills[0];
  const collections = data.activities.collections_logged?.score ?? -1;
  const updated = player.data.updatedAt ? new Date(player.data.updatedAt).toLocaleString() : "never";

  // The smallest card only shows the first four.
  return (
    <Widget.Stats isLoading={gains.isLoading || (!gains.data && !gains.error)} actions={actions}>
      <Widget.Stats.Item
        title={`${player.data.displayName} · Total level`}
        value={formatNumber(data.skills.overall.level)}
        fraction={data.skills.overall.level / MAX_TOTAL_LEVEL}
        tooltip={`${formatNumber(data.skills.overall.experience)} XP. Last updated on Wise Old Man: ${updated}.${
          reloadError ? ` Last reload failed: ${reloadError.message}.` : ""
        }`}
      />
      <Widget.Stats.Item
        title="XP this week"
        value={gainsFailed ? "—" : `+${formatShort(week.xp)}`}
        tooltip={gainsTooltip}
      />
      <Widget.Stats.Item
        title="Boss kills this week"
        value={gainsFailed ? "—" : `+${formatNumber(week.bossKills)}`}
        tooltip={gainsTooltip}
      />
      {collections >= 0 && <Widget.Stats.Item title="Collections logged" value={formatNumber(collections)} />}
      <Widget.Stats.Item
        title="Combat level"
        value={String(player.data.combatLevel)}
        fraction={player.data.combatLevel / MAX_COMBAT_LEVEL}
      />
      <Widget.Stats.Item
        title={topSkill ? `Most trained: ${skillName(topSkill.metric)}` : "Most trained this week"}
        value={topSkill ? `+${formatShort(topSkill.experience.gained)}` : "—"}
        tooltip={gainsTooltip}
      />
    </Widget.Stats>
  );
}
