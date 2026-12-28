import { Color, Icon, LaunchType, MenuBarExtra, launchCommand, showHUD } from "@raycast/api";
import { Index, Prediction, useAnswer } from "./api";
import { findLatest, findNext, raceDay } from "./races";

async function openRacePrediction() {
  try {
    await launchCommand({ name: "race-prediction", type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Couldn't open Race Prediction. Check that it's enabled in Raycast's settings.");
  }
}

const trophy = { source: Icon.Trophy, tintColor: Color.Yellow };

export default function Command() {
  const index = useAnswer<Index>("index.json");
  const race = index.data && findNext(index.data);
  // Between seasons there is no next race, so the latest one supplies the model's record.
  const source = race ?? (index.data && findLatest(index.data));
  const file = useAnswer<Prediction>(source?.prediction ? `${source.year}/${source.round}/prediction.json` : null);
  const winner = race && file.data?.order[0];
  const record = file.data?.season_record;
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
              <MenuBarExtra.Item title={`Predicted winner: ${winner.name}`} icon={trophy} />
              <MenuBarExtra.Item
                icon={{ source: Icon.BullsEye, tintColor: Color.Green }}
                title={`The model calls ${Math.round(file.data.model_error.model.winner * 100)}% of winners`}
              />
            </>
          ) : (
            <MenuBarExtra.Item title={error ? "Couldn't load the prediction" : "Predicted after qualifying"} />
          )}
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Item
          icon={error ? Icon.Warning : Icon.Calendar}
          title={error ? "Couldn't load the data" : "No upcoming race yet"}
        />
      )}
      {source && record && (
        <MenuBarExtra.Section title={`Model's ${source.year} Record`}>
          <MenuBarExtra.Item icon={trophy} title={`Winners called: ${record.winners_called} of ${record.races}`} />
          <MenuBarExtra.Item
            icon={{ source: Icon.BullsEye, tintColor: Color.Green }}
            title={`Average miss: ${record.average_places_off} places`}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Race Prediction" icon={Icon.List} onAction={openRacePrediction} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
