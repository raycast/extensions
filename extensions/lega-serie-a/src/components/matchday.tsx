import { Action, ActionPanel, Color, Icon, Image, List } from "@raycast/api";
import { formatDate } from "date-fns";
import { JSX } from "react";
import { Match } from "../types";
import { matchClock, matchUrl } from "../utils";

interface PropsType {
  date: string;
  fixtures: Match[];
  // The site's path for the competition, for match links: "serie-a" or "coppa-italia".
  competition?: string;
  actionPanel?: JSX.Element;
}

const score = (match: Match) =>
  `${match.home.shortName} ${match.providerHomeScore ?? 0} - ${match.providerAwayScore ?? 0} ${match.away.shortName}`;

export default function Matchday(props: PropsType) {
  const { date, fixtures, competition, actionPanel } = props;

  return (
    <List.Section title={date}>
      {fixtures.map((match) => {
        const accessories: List.Item.Accessory[] = match.stadiumName
          ? [{ text: match.stadiumName }]
          : [];

        const broadcasters = Object.entries(match.editorial?.broadcasters ?? {})
          .filter(
            ([key, name]) => key.startsWith("broadcasterNational") && name,
          )
          .map(([, name]) => name);
        if (match.status === "UPCOMING" && broadcasters.length) {
          accessories.push({
            icon: Icon.Video,
            tooltip: broadcasters.join(", "),
          });
        }

        const tbc = match.isUnknownKickOffTime;

        let icon: Image.ImageLike = Icon.Clock;
        let title = tbc ? "TBC" : formatDate(match.matchDateUtc, "HH:mm");
        if (match.status === "LIVE") {
          icon = { source: Icon.Livestream, tintColor: Color.Red };
          accessories.unshift({
            tag: { value: matchClock(match), color: Color.Red },
          });
        } else if (match.status === "FINISHED") {
          icon = { source: Icon.CheckCircle, tintColor: Color.Green };
        } else if (match.status !== "UPCOMING") {
          // Postponed, canceled, suspended or abandoned.
          icon = { source: Icon.XMarkCircle, tintColor: Color.Orange };
          title = match.status.charAt(0) + match.status.slice(1).toLowerCase();
        } else if (!tbc) {
          icon = Icon.Calendar;
        }

        const started = match.status === "LIVE" || match.status === "FINISHED";

        return (
          <List.Item
            key={match.matchId}
            title={title}
            subtitle={
              started
                ? score(match)
                : `${match.home.shortName} - ${match.away.shortName}`
            }
            icon={icon}
            accessories={accessories}
            keywords={[
              match.home.shortName,
              match.home.officialName,
              match.away.shortName,
              match.away.officialName,
            ]}
            actions={
              <ActionPanel>
                {match.editorial?.highlightsUrl && (
                  <Action.OpenInBrowser
                    title="Highlights"
                    icon={Icon.Highlight}
                    url={match.editorial.highlightsUrl}
                  />
                )}
                {match.status === "UPCOMING" && match.editorial?.ticketsUrl && (
                  <Action.OpenInBrowser
                    title="Buy Ticket"
                    icon={Icon.Wallet}
                    url={match.editorial.ticketsUrl}
                  />
                )}
                <Action.OpenInBrowser url={matchUrl(match, competition)} />
                {actionPanel}
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  );
}
