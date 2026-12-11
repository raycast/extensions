import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API_HEADERS, BASE_API_URL } from "../constants";
import { DriverStandingResponse } from "../types";
import { getFlag } from "../utils";

// Widgets show at most 12 items. Raycast fits as many rows as the card size allows
// (3, 6 or 9 per page) and pages through the rest, so pass the top 12.
const MAX_ITEMS = 12;

export default function DriverStandingsWidget() {
  const { data, isLoading, error, revalidate } = useFetch<DriverStandingResponse>(
    `${BASE_API_URL}/f1/current/driverStandings.json`,
    {
      headers: API_HEADERS,
      // Widgets can't show toasts on their own, so the card shows the error instead.
      onError: () => {},
    },
  );

  const standingsList = data?.MRData.StandingsTable.StandingsLists[0];
  const standings = standingsList?.DriverStandings.slice(0, MAX_ITEMS) ?? [];
  const season = standingsList?.season ?? data?.MRData.StandingsTable.season;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Driver Standings"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "driver", type: LaunchType.UserInitiated })}
          />
          {season && (
            <Action.OpenInBrowser
              title="View on Formula1.com"
              url={`https://www.formula1.com/en/results/${season}/drivers`}
              icon="🏎️"
            />
          )}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load standings" subtitle="Check your connection and reload" />
      ) : (
        <Widget.EmptyState title="No standings yet" subtitle="The season hasn't started" />
      )}
      {standings.map((standing) => {
        const team = standing.Constructors[standing.Constructors.length - 1]?.name;
        const wins = Number(standing.wins);
        return (
          <Widget.List.Item
            key={standing.Driver.driverId}
            id={standing.Driver.driverId}
            icon={{
              value: { source: `${standing.position}.png`, tintColor: Color.PrimaryText },
              tooltip: team ?? `P${standing.position}`,
            }}
            title={`${getFlag(standing.Driver.nationality)} ${standing.Driver.familyName}`}
            accessories={[
              {
                text: `${standing.points} pts`,
                tooltip: `${wins} ${wins === 1 ? "win" : "wins"}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Open Driver Standings"
                  icon={Icon.List}
                  onAction={() => launchCommand({ name: "driver", type: LaunchType.UserInitiated })}
                />
                <Action.OpenInBrowser title="View on Wikipedia.org" url={standing.Driver.url} icon="wikipedia.png" />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
