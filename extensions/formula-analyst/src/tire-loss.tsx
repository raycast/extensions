import { Icon, List } from "@raycast/api";
import { Compound, Tires } from "./api";
import { wearChart } from "./charts";
import { useRace } from "./races";
import { tireName } from "./tires";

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
            detail={<StintDetail laps={laps} data={data} />}
          />
        ))}
    </List>
  );
}

function StintDetail({ laps, data }: { laps: string; data: Tires }) {
  const lost = data.seconds_lost[laps];
  const rows = COMPOUNDS.map((compound) => {
    const loss = lost[compound];
    const longest = data.longest_predicted_laps[compound];
    const upTo = longest ? `${longest} laps` : "Not predicted";
    return loss
      ? `| ${tireName(compound)} | ${loss.stint_total.toFixed(1)} s | ${loss.last_lap.toFixed(2)} s | ${upTo} |`
      : `| ${tireName(compound)} | No data | No data | ${upTo} |`;
  });
  const gains = Object.values(lost).some((loss) => loss.stint_total < 0 || loss.last_lap < 0);
  const error = data.model_error;
  return (
    <List.Item.Detail
      markdown={[
        `Seconds lost to wear over **${laps} laps**, against a set that stays fresh.`,
        "",
        wearChart(data.seconds_lost, laps),
        "",
        "| Compound | Whole stint | Last lap | Predicted up to |",
        "| --- | --- | --- | --- |",
        ...rows,
        ...(gains ? ["", "A minus means the tire got quicker as the stint went on."] : []),
        "",
        `Measured error: **${error.mean_abs_error_seconds_per_lap} s per lap**. A straight line per compound is ${error.straight_line_per_compound} off, and assuming no wear ${error.assuming_no_wear}.`,
        "",
        error.method,
      ].join("\n")}
    />
  );
}
