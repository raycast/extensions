import { Icon, LaunchType, MenuBarExtra, launchCommand, showHUD } from "@raycast/api";
import { Index, Prediction, useAnswer } from "./api";
import { findNext, raceDay } from "./races";

async function openRacePrediction() {
  try {
    await launchCommand({ name: "race-prediction", type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Couldn't open Race Prediction. Check that it's enabled in Raycast's settings.");
  }
}

export default function Command() {
  const index = useAnswer<Index>("index.json");
  const race = index.data && findNext(index.data);
  const file = useAnswer<Prediction>(race?.prediction ? `${race.year}/${race.round}/prediction.json` : null);
  const winner = file.data?.order[0];
  const error = index.data ? file.error : index.error;
  const event = race?.event.replace(" Grand Prix", " GP");
  return (
    <MenuBarExtra
      icon={Icon.LineChart}
      title={event && winner ? `${event}: ${winner.driver}` : event}
      tooltip="Formula Analyst"
      isLoading={index.isLoading || file.isLoading}
    >
      {race ? (
        <MenuBarExtra.Section title={`${race.event}, ${raceDay(race)}`}>
          {winner && file.data ? (
            <>
              <MenuBarExtra.Item title={`Predicted winner: ${winner.name}`} icon={Icon.Trophy} />
              <MenuBarExtra.Item
                title={`The model calls ${Math.round(file.data.model_error.model.winner * 100)}% of winners`}
              />
            </>
          ) : (
            <MenuBarExtra.Item title={error ? "Couldn't load the prediction" : "Predicted after qualifying"} />
          )}
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Item title={error ? "Couldn't load the data" : "No upcoming race yet"} />
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Race Prediction" icon={Icon.List} onAction={openRacePrediction} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
