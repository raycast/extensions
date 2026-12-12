import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { format } from "date-fns";
import { useMemo } from "react";
import { useSeasonMatches } from "../lib/data";
import {
  byImportance,
  formatFixture,
  formatRoundDates,
  formatScore,
  getCurrentRound,
  groupIntoRounds,
  stateLabel,
} from "../lib/match";
import { useMatchRefresh } from "../lib/refresh";
import { Match } from "../types";
import { OpenCommandAction, RefreshAction } from "./shared";

const describe = (match: Match): { title: string; icon: Image.ImageLike; status: Widget.Text } => {
  const label = stateLabel(match);
  if (label) {
    return {
      title: formatFixture(match, { short: true }),
      icon: { source: Icon.XMarkCircle, tintColor: Color.Orange },
      status: { value: label, color: Color.Orange },
    };
  }

  if (match.state === "live") {
    return {
      title: formatScore(match),
      icon: { source: Icon.Livestream, tintColor: Color.Red },
      status: { value: match.clock, color: Color.Red },
    };
  }

  if (match.state === "finished") {
    return {
      title: formatScore(match),
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      status: { value: "FT" },
    };
  }

  return {
    title: formatFixture(match, { short: true }),
    icon: Icon.Calendar,
    status: { value: match.hasKickoffTime ? format(match.kickoff, "EEE HH:mm") : format(match.kickoff, "EEE") },
  };
};

export default function Matchday() {
  const { data: matches, error, isLoading, revalidate } = useSeasonMatches({ keepToast: false });

  const round = useMemo(() => (matches ? getCurrentRound(groupIntoRounds(matches)) : undefined), [matches]);
  const shown = round ? byImportance(round.matches) : [];

  useMatchRefresh(shown, revalidate);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction title="Open Fixtures" icon={Icon.Calendar} command="fixtures" />
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {shown.map((match) => {
        const { title, icon, status } = describe(match);

        return (
          <Widget.List.Item
            key={match.id}
            id={match.id}
            title={title}
            icon={icon}
            accessories={[
              {
                text: status,
                tooltip: [
                  `${match.home.club.name} vs ${match.away.club.name}`,
                  match.venue,
                  round && formatRoundDates(round),
                ]
                  .filter(Boolean)
                  .join(" · "),
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Match Page" url={match.url} />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn't Load the Round" : "No Matches to Come"}
        subtitle={error?.message ?? "Next season's fixtures aren't out yet."}
      />
    </Widget.List>
  );
}
