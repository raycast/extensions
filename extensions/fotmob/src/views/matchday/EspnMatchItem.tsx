import type { ReactNode } from "react";
import type { Image } from "@raycast/api";
import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, open, showToast } from "@raycast/api";
import type { EspnMatch, EspnTeam } from "@/types/match-day";
import { prettyDate } from "@/utils/date";
import { resolveFotmobMatch } from "@/utils/fotmob-bridge";
import { launchMatchDetailCommand } from "@/utils/launcher/launchMatchDetailCommand";
import { launchTeamCommand } from "@/utils/launcher/launchTeamDetailCommand";
import { buildMatchDetailUrl } from "@/utils/url-builder";

function statusIcon(match: EspnMatch): Image {
  switch (match.status) {
    case "live":
      return { source: Icon.PlayFilled, tintColor: Color.Green };
    case "finished":
      return { source: Icon.CheckCircle, tintColor: Color.SecondaryText };
    case "postponed":
      return { source: Icon.XMarkCircleFilled, tintColor: Color.Red };
    default:
      return { source: Icon.Calendar, tintColor: Color.Blue };
  }
}

function title(match: EspnMatch) {
  const { home, away } = match;
  const score = `${home.name} ${home.score ?? 0} - ${away.score ?? 0} ${away.name}`;
  switch (match.status) {
    case "live":
      return `${match.detail || "Live"} | ${score}`;
    case "finished":
      return `${match.detail || "FT"} | ${score}`;
    case "postponed":
      return `${match.detail || "PP"} | ${home.name} - ${away.name}`;
    default:
      return `${home.name} - ${away.name}`;
  }
}

async function withFotmobMatch(
  match: EspnMatch,
  use: (ref: { matchId: string; teamId?: string }) => void | Promise<void>,
  side?: EspnTeam,
) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Finding the match on FotMob" });
  try {
    const ref = await resolveFotmobMatch(match);
    if (!ref) {
      toast.style = Toast.Style.Failure;
      toast.title = "FotMob doesn't list this match";
      toast.message = "Open it on ESPN instead";
      return;
    }
    await toast.hide();
    const teamId = side === undefined ? undefined : side === match.home ? ref.homeTeamId : ref.awayTeamId;
    await use({ matchId: ref.matchId, teamId });
  } catch (error) {
    // The progress toast may already be hidden, so show a new one.
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't open this on FotMob",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export default function EspnMatchItem({
  match,
  leagueName,
  additionalActions,
}: {
  match: EspnMatch;
  leagueName: string;
  additionalActions?: ReactNode;
}) {
  return (
    <List.Item
      title={title(match)}
      subtitle={prettyDate(match.utcTime)}
      icon={statusIcon(match)}
      keywords={[match.home.name, match.away.name, leagueName]}
      accessories={[
        { icon: match.home.logo, tooltip: match.home.name },
        { icon: match.away.logo, tooltip: match.away.name },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Match Actions">
            <Action
              icon={Icon.AppWindowSidebarRight}
              title="Show Match Details"
              onAction={() => withFotmobMatch(match, ({ matchId }) => launchMatchDetailCommand(matchId))}
            />
            <Action.OpenInBrowser
              icon={Icon.Globe}
              title="View Match on ESPN"
              url={match.link}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action
              icon={Icon.Globe}
              title="View Match on Fotmob"
              onAction={() => withFotmobMatch(match, ({ matchId }) => open(buildMatchDetailUrl(matchId)))}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Team Actions">
            {[match.home, match.away].map((team, index) => (
              <Action
                key={team.id || team.name}
                icon={Icon.Person}
                title={`View ${team.name} Details`}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: index === 0 ? "h" : "a" },
                  Windows: { modifiers: ["ctrl", "shift"], key: index === 0 ? "h" : "a" },
                }}
                onAction={() =>
                  withFotmobMatch(
                    match,
                    ({ teamId }) => {
                      if (!teamId) throw new Error(`FotMob has no id for ${team.name}`);
                      return launchTeamCommand(teamId);
                    },
                    team,
                  )
                }
              />
            ))}
          </ActionPanel.Section>
          {additionalActions && (
            <ActionPanel.Section title="Additional Actions">{additionalActions}</ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
