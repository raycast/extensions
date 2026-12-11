import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatDate } from "date-fns";
import groupBy from "lodash.groupby";
import { useState } from "react";
import { competitionIds, getMatchdays, getMatches, getSeasons } from "./api";
import Matchday from "./components/matchday";

// The current edition's rounds, from the preliminary round to the final.
const getRounds = async () => {
  const [season] = await getSeasons(competitionIds.coppaItalia);

  return {
    seasonId: season.seasonId,
    rounds: await getMatchdays(season.seasonId),
  };
};

export default function Fixture() {
  const [roundId, setRoundId] = useState<string>();

  const { data } = usePromise(getRounds, [], {
    // Open on the first round still to be played, or the final once it has been.
    onData: ({ rounds }) => {
      setRoundId(
        (
          rounds.find((r) => r.matchdayStatus !== "Played") ??
          rounds[rounds.length - 1]
        )?.matchSetId,
      );
    },
  });

  const { data: matches, isLoading } = usePromise(
    async (seasonId?: string, round?: string) =>
      seasonId && round ? getMatches(seasonId, round) : [],
    [data?.seasonId, roundId],
  );

  const matchday = groupBy(matches, (m) =>
    m.isUnknownKickOffTime && m.status === "UPCOMING"
      ? "To be defined"
      : formatDate(m.matchDateUtc, "eeee, dd MMM yyyy"),
  );

  return (
    <List
      throttle
      isLoading={isLoading || !data}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Round"
          value={roundId}
          onChange={setRoundId}
        >
          {data?.rounds.map((round) => (
            <List.Dropdown.Item
              key={round.matchSetId}
              value={round.matchSetId}
              title={round.name}
            />
          ))}
        </List.Dropdown>
      }
    >
      {Object.entries(matchday).map(([date, fixtures]) => {
        return (
          <Matchday
            date={date}
            fixtures={fixtures}
            competition="coppa-italia"
            key={date}
          />
        );
      })}
    </List>
  );
}
