import { Icon, List } from "@raycast/api";
import { Compound, Tires } from "./api";
import { useRace } from "./races";
import { tireColor, tireName } from "./tires";

const COMPOUNDS: Compound[] = ["SOFT", "MEDIUM", "HARD"];

export default function Command() {
  const { race, data, isLoading, picker, empty } = useRace<Tires>("tyres");
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data)}
      searchBarPlaceholder="Choose a stint"
      searchBarAccessory={picker || undefined}
    >
      {empty}
      {race &&
        data &&
        Object.keys(data.seconds_lost).map((laps) => (
          <List.Item
            key={laps}
            icon={Icon.Stopwatch}
            title={`${laps}-Lap Stint`}
            detail={<StintDetail laps={laps} race={`${race.event} ${race.year}`} data={data} />}
          />
        ))}
    </List>
  );
}

function StintDetail({ laps, race, data }: { laps: string; race: string; data: Tires }) {
  const { Label, Separator } = List.Item.Detail.Metadata;
  const lost = data.seconds_lost[laps];
  const rows = COMPOUNDS.map((compound) => {
    const loss = lost[compound];
    return loss
      ? `| ${tireName(compound)} | ${loss.stint_total.toFixed(1)} s | ${loss.last_lap.toFixed(2)} s |`
      : `| ${tireName(compound)} | No data | No data |`;
  });
  const gains = Object.values(lost).some((loss) => loss.stint_total < 0 || loss.last_lap < 0);
  const error = data.model_error;
  return (
    <List.Item.Detail
      markdown={[
        `## ${laps} Laps, ${race}`,
        "",
        "Time lost to wear, against a set that stays fresh.",
        "",
        "| Compound | Whole stint | Last lap |",
        "| --- | --- | --- |",
        ...rows,
        ...(gains ? ["", "A minus means the tire got quicker as the stint went on."] : []),
      ].join("\n")}
      metadata={
        <List.Item.Detail.Metadata>
          {COMPOUNDS.map((compound) => (
            <Label
              key={compound}
              title={`${tireName(compound)} Predicted Up To`}
              icon={{ source: Icon.CircleFilled, tintColor: tireColor(compound) }}
              text={
                data.longest_predicted_laps[compound]
                  ? `${data.longest_predicted_laps[compound]} laps`
                  : "Not predicted"
              }
            />
          ))}
          <Separator />
          <Label title="Measured Error" text={`${error.mean_abs_error_seconds_per_lap} s per lap`} />
          <Label title="Straight Line per Compound" text={`${error.straight_line_per_compound} s per lap`} />
          <Label title="Assuming No Wear" text={`${error.assuming_no_wear} s per lap`} />
          <Label title="Method" text={error.method} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
