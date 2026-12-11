import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API_HEADERS, BASE_API_URL } from "../constants";
import { ConstructorStandingResponse } from "../types";
import { getFlag } from "../utils";

// Widgets show at most 12 items. The grid usually has 10 or 11 teams, so every team fits:
// Raycast shows 3, 6 or 9 rows per page depending on the card size and pages through the rest.
const MAX_ITEMS = 12;

export default function ConstructorStandingsWidget() {
  const { data, isLoading, error, revalidate } = useFetch<ConstructorStandingResponse>(
    `${BASE_API_URL}/f1/current/constructorStandings.json`,
    {
      headers: API_HEADERS,
      // Widgets can't show toasts on their own, so the card shows the error instead.
      onError: () => {},
    },
  );

  const standingsList = data?.MRData.StandingsTable.StandingsLists[0];
  const standings = standingsList?.ConstructorStandings.slice(0, MAX_ITEMS) ?? [];
  const season = standingsList?.season ?? data?.MRData.StandingsTable.season;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            // @raycast/prefer-title-case trips over the word "Constructor" (it resolves Object.prototype.constructor)
            // eslint-disable-next-line @raycast/prefer-title-case
            title="Open Constructor Standings"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "constructor", type: LaunchType.UserInitiated })}
          />
          {season && (
            <Action.OpenInBrowser
              title="View on Formula1.com"
              url={`https://www.formula1.com/en/results/${season}/team`}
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
        const wins = Number(standing.wins);
        return (
          <Widget.List.Item
            key={standing.Constructor.constructorId}
            id={standing.Constructor.constructorId}
            icon={{
              value: { source: `${standing.position}.png`, tintColor: Color.PrimaryText },
              tooltip: `P${standing.position}`,
            }}
            title={`${getFlag(standing.Constructor.nationality)} ${standing.Constructor.name}`}
            accessories={[
              {
                text: `${standing.points} pts`,
                tooltip: `${wins} ${wins === 1 ? "win" : "wins"}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  // eslint-disable-next-line @raycast/prefer-title-case
                  title="Open Constructor Standings"
                  icon={Icon.List}
                  onAction={() => launchCommand({ name: "constructor", type: LaunchType.UserInitiated })}
                />
                <Action.OpenInBrowser
                  title="View on Wikipedia.org"
                  url={standing.Constructor.url}
                  icon="wikipedia.png"
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
