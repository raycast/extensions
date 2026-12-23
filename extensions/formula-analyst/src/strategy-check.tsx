import { List } from "@raycast/api";
import { Plan, Strategy } from "./api";
import { useRace } from "./races";
import { tireColor, tireName } from "./tires";

type DriverPlan = Strategy["drivers"][number];

export default function Command() {
  const { race, data, isLoading, picker, empty } = useRace<Strategy>("strategy");
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data)}
      searchBarPlaceholder="Search drivers"
      searchBarAccessory={picker || undefined}
    >
      {empty}
      {race &&
        data?.drivers.map((row) => (
          <List.Item
            key={row.driver}
            title={`${row.finished}. ${row.name}`}
            keywords={[row.driver]}
            accessories={[{ text: gap(row) }]}
            detail={<PlanDetail row={row} race={`${race.event} ${race.year}`} data={data} />}
          />
        ))}
    </List>
  );
}

const gap = ({ gap_seconds: gap }: Plan) => (gap === null ? "Not timed" : `${gap < 0 ? "" : "+"}${gap.toFixed(1)} s`);

function verdict({ gap_seconds: gap }: Plan): string {
  if (gap === null) return "";
  // Happens when a driver ran a tire past the model's range, which the ranked plans avoid.
  if (gap < 0) return `The real plan came out **${-gap} s** quicker than any plan the model ranks.`;
  return `The real plan was **${gap.toFixed(1)} s** slower than the model's best. A few seconds is a tie.`;
}

function describe(plan: Plan): string {
  const tires = plan.tyres.map(tireName).join(" → ") || "Unknown tires";
  if (!plan.pit_laps.length) return `${tires}, no stops`;
  return `${tires}, pit ${plan.pit_laps.length === 1 ? "lap" : "laps"} ${plan.pit_laps.join(", ")}`;
}

function PlanDetail({ row, race, data }: { row: DriverPlan; race: string; data: Strategy }) {
  const { Label, Separator, TagList } = List.Item.Detail.Metadata;
  const best = [...data.one_stop_plans, ...data.two_stop_plans].find((plan) => plan.gap_seconds === 0);
  const plans = (title: string, options: Plan[]) =>
    options.length
      ? ["", `### ${title}`, "", ...options.map((plan) => `- ${describe(plan)}: ${gap(plan)}${plan.note ? "*" : ""}`)]
      : [];
  const starred = [...data.one_stop_plans, ...data.two_stop_plans].some((plan) => plan.note);
  return (
    <List.Item.Detail
      markdown={[
        `## ${row.name}, ${race}`,
        "",
        verdict(row),
        ...(row.note ? ["", row.note] : []),
        ...data.warnings.map((warning) => `\n> ${warning}`),
        ...plans("One-Stop Plans", data.one_stop_plans),
        ...plans("Two-Stop Plans", data.two_stop_plans),
        ...(starred ? ["", "\\* Runs a tire past the model's range, so the time is optimistic."] : []),
      ].join("\n")}
      metadata={
        <List.Item.Detail.Metadata>
          <TagList title="Real Plan">
            {row.tyres.map((compound, position) => (
              <TagList.Item key={position} text={tireName(compound)} color={tireColor(compound)} />
            ))}
          </TagList>
          <Label title="Pit Laps" text={row.pit_laps.join(", ") || "None"} />
          {best && <Label title="Best Plan" text={describe(best)} />}
          <Label title="Gap to Best Plan" text={gap(row)} />
          <Label title="Pit Stop Costs" text={`${data.pit_loss_seconds} s`} />
          <Separator />
          <Label title="Measured Error" text={`${data.model_error.mean_abs_error_seconds_per_lap} s per lap`} />
          <Label title="About the Error" text={data.model_error.note} />
          <Label title="Method" text={data.model_error.method} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
