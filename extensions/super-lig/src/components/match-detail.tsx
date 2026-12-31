import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { Match, MatchEvent } from "../types";
import { formatKickoff, formatScore, hasStarted, stateLabel } from "../lib/match";
import { findMatch, useSeasonMatches } from "../lib/data";
import { useMatchRefresh } from "../lib/refresh";

const EVENT_ICONS: Record<MatchEvent["kind"], string> = {
  goal: "⚽️",
  penalty: "⚽️ (pen.)",
  "own-goal": "⚽️ (o.g.)",
  yellow: "🟨",
  red: "🟥",
};

const eventLine = (event: MatchEvent) =>
  `\`${event.minute.padEnd(6)}\` ${EVENT_ICONS[event.kind]} ${event.player ?? "Unknown player"}`;

const eventsTable = (match: Match) => {
  const sides = [match.home, match.away].map((side) => {
    const events = match.events.filter((e) => e.clubId === side.club.id);

    return `### ${side.club.name}\n\n${events.length ? events.map(eventLine).join("  \n") : "_Nothing yet_"}`;
  });

  return sides.join("\n\n");
};

const markdown = (match: Match) => {
  const header = hasStarted(match)
    ? `# ${match.home.club.name} ${match.home.score}–${match.away.score} ${match.away.club.name}`
    : `# ${match.home.club.name} vs ${match.away.club.name}`;

  return [header, hasStarted(match) ? eventsTable(match) : undefined].filter(Boolean).join("\n\n");
};

const statusText = (match: Match) =>
  match.state === "live" ? `Live · ${match.clock}` : match.state === "finished" ? "Full time" : stateLabel(match);

/** A match's page. It reads the match from the season's cache, so it keeps up while the match is in play. */
export function MatchDetail({ match: initial }: { match: Match }) {
  const { data, isLoading, revalidate } = useSeasonMatches();
  const match = findMatch(data, initial.id) ?? initial;
  const status = statusText(match);

  useMatchRefresh([match], revalidate);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={
        hasStarted(match) ? formatScore(match) : `${match.home.club.shortName} vs ${match.away.club.shortName}`
      }
      markdown={markdown(match)}
      metadata={
        <Detail.Metadata>
          {status && (
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text={status}
                color={match.state === "live" ? Color.Red : match.state === "finished" ? Color.Green : Color.Orange}
              />
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Label title="Kick-off" text={formatKickoff(match)} icon={Icon.Calendar} />
          {match.venue && (
            <Detail.Metadata.Label
              title="Stadium"
              text={match.city ? `${match.venue}, ${match.city}` : match.venue}
              icon={Icon.Pin}
            />
          )}
          {(match.home.form || match.away.form) && <Detail.Metadata.Separator />}
          {match.home.form && (
            <Detail.Metadata.Label
              title={`${match.home.club.shortName} form`}
              text={match.home.form}
              icon={match.home.club.logo}
            />
          )}
          {match.away.form && (
            <Detail.Metadata.Label
              title={`${match.away.club.shortName} form`}
              text={match.away.form}
              icon={match.away.club.logo}
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="ESPN" text="Match page" target={match.url} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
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
  );
}
