import { Action, ActionPanel, Color, Icon, Image, Keyboard, LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { MatchDetail } from "./components/match-detail";
import { ClubDropdown } from "./components/club-dropdown";
import { LoadErrorView } from "./components/load-error";
import { useSeasonMatches } from "./lib/data";
import {
  ANY_CLUB,
  formatFixture,
  formatRoundDates,
  formatScore,
  getCurrentRound,
  groupIntoRounds,
  hasStarted,
  playsIn,
  resultFor,
  stateLabel,
} from "./lib/match";
import { useMatchRefresh } from "./lib/refresh";
import { Match } from "./types";
import { format } from "date-fns";

type LaunchContext = { clubId?: string };

const RESULT_COLORS = { W: Color.Green, D: Color.Yellow, L: Color.Red } as const;

const matchIcon = (match: Match, clubId: string): Image.ImageLike => {
  if (match.state === "live") return { source: Icon.Livestream, tintColor: Color.Red };
  if (match.state === "postponed" || match.state === "canceled")
    return { source: Icon.XMarkCircle, tintColor: Color.Orange };
  if (match.state === "finished") {
    const result = clubId === ANY_CLUB ? undefined : resultFor(match, clubId);
    return result
      ? { source: Icon.CircleFilled, tintColor: RESULT_COLORS[result] }
      : { source: Icon.CheckCircle, tintColor: Color.SecondaryText };
  }

  return Icon.Calendar;
};

const matchAccessories = (match: Match): List.Item.Accessory[] => {
  const label = stateLabel(match);
  if (label) return [{ tag: { value: label, color: Color.Orange } }];
  if (match.state === "live") return [{ tag: { value: match.clock, color: Color.Red } }];
  if (match.state === "finished") return [{ text: format(match.kickoff, "EEE d MMM") }];

  return [
    {
      text: match.hasKickoffTime
        ? format(match.kickoff, "EEE d MMM, HH:mm")
        : `${format(match.kickoff, "EEE d MMM")}, TBC`,
    },
  ];
};

export default function Fixtures(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const [clubId, setClubId] = useState(props.launchContext?.clubId ?? ANY_CLUB);
  const { data: matches = [], error, isLoading, revalidate } = useSeasonMatches();

  const rounds = useMemo(() => groupIntoRounds(matches), [matches]);
  const current = useMemo(() => getCurrentRound(rounds), [rounds]);

  useMatchRefresh(current?.matches ?? [], revalidate);

  const visible = rounds
    .map((round) => ({ round, matches: round.matches.filter((m) => playsIn(m, clubId)) }))
    .filter((r) => r.matches.length > 0);

  // Open at the current round, or at the club's first match on or after it.
  const selected =
    visible.find((r) => current && r.round.start >= current.start)?.matches[0]?.id ??
    visible[visible.length - 1]?.matches[0]?.id;

  return (
    <List
      isLoading={isLoading}
      selectedItemId={selected}
      searchBarPlaceholder="Search by club or stadium"
      searchBarAccessory={<ClubDropdown value={clubId} onChange={setClubId} />}
    >
      {visible.map(({ round, matches }) => (
        <List.Section
          key={round.id}
          title={formatRoundDates(round)}
          subtitle={round === current ? "This round" : undefined}
        >
          {matches.map((match) => (
            <List.Item
              key={match.id}
              id={match.id}
              icon={matchIcon(match, clubId)}
              title={hasStarted(match) ? formatScore(match, { short: false }) : formatFixture(match)}
              subtitle={match.venue}
              keywords={[match.home.club.name, match.away.club.name, match.venue ?? "", match.city ?? ""]}
              accessories={matchAccessories(match)}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Match" icon={Icon.Sidebar} target={<MatchDetail match={match} />} />
                  <Action.OpenInBrowser title="Open Match Page" url={match.url} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {error && !isLoading ? (
        <LoadErrorView title="Couldn't Load the Fixtures" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title={isLoading ? "Loading fixtures…" : "No matches"}
          description={isLoading ? undefined : "The fixtures for this season aren't out yet."}
        />
      )}
    </List>
  );
}
