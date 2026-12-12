import { Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  daysAgo,
  fmtDuration,
  getSleep,
  getSteps,
  getStress,
  getSummaries,
  hours,
  isoDate,
  sleepScore,
} from "../lib/garmin";
import { GarminEmptyState, primaryActions } from "../lib/ui";

const DAYS = 7;

async function load() {
  const start = isoDate(daysAgo(DAYS - 1));
  const end = isoDate(new Date());
  const [steps, stress, sleep, summaries] = await Promise.all([
    getSteps(start, end),
    getStress(start, end),
    getSleep(start, end),
    getSummaries(start, end),
  ]);
  return { steps, stress, sleep, summaries };
}

const byDate = <T extends { calendarDate: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.calendarDate.localeCompare(b.calendarDate));

const last = <T,>(xs: T[]) => xs[xs.length - 1];
const nz = (n: number | undefined) => (n && n > 0 ? n : null);

function stressColor(level: number | undefined) {
  if (level === undefined) return Color.SecondaryText;
  if (level < 26) return Color.Blue; // rest
  if (level < 51) return Color.Yellow; // low
  if (level < 76) return Color.Orange; // medium
  return Color.Red; // high
}

export default function Trends() {
  const { data, isLoading, error, revalidate } = useCachedPromise(load, [], { onError: () => {} });

  const steps = byDate(data?.steps ?? []);
  const stress = byDate(data?.stress ?? []);
  const sleep = byDate(data?.sleep ?? []);
  const hr = byDate(data?.summaries ?? []);

  const todaySteps = last(steps);
  const stepPct = todaySteps?.stepGoal ? Math.round((todaySteps.totalSteps / todaySteps.stepGoal) * 100) : undefined;

  const restingHr = hr.map((d) => nz(d.heartRate?.restingValue));
  const latestHr = last(hr.filter((d) => d.heartRate?.restingValue));

  const stressPoints = stress.map((d) => nz(d.values?.overallStressLevel));
  const latestStress = last(stress.filter((d) => d.values?.overallStressLevel > 0));
  const stressLevel = latestStress?.values.overallStressLevel;

  const sleepHours = sleep.map((d) => nz(d.sleepTimeSeconds && hours(d.sleepTimeSeconds)));
  const latestSleep = last(sleep.filter((d) => d.sleepTimeSeconds));
  const score = sleepScore(latestSleep);

  const hasData = steps.length || stress.length || sleep.length || hr.length;

  return (
    <Widget.Charts isLoading={isLoading} actions={primaryActions(error, revalidate)}>
      <GarminEmptyState error={error} />
      {hasData ? (
        <Widget.Charts.Item
          id="steps"
          title="Steps"
          color={Color.Green}
          min={0}
          points={steps.map((d) => d.totalSteps)}
          referenceLine={todaySteps?.stepGoal}
          accessories={[
            { icon: { source: Icon.Footprints, tintColor: Color.Green } },
            { text: todaySteps ? todaySteps.totalSteps.toLocaleString("en-US") : "–" },
            ...(stepPct !== undefined ? [{ text: { value: `${stepPct}%`, color: Color.SecondaryText } }] : []),
          ]}
        />
      ) : null}
      {hasData ? (
        <Widget.Charts.Item
          id="heart"
          title="Resting HR"
          color={Color.Red}
          points={restingHr}
          accessories={[
            { icon: { source: Icon.Heart, tintColor: Color.Red } },
            { text: latestHr ? `${latestHr.heartRate?.restingValue} bpm` : "–" },
          ]}
        />
      ) : null}
      {hasData ? (
        <Widget.Charts.Item
          id="stress"
          title="Stress"
          color={stressColor(stressLevel)}
          min={0}
          max={100}
          points={stressPoints}
          accessories={[
            { icon: { source: Icon.BoltDisabled, tintColor: stressColor(stressLevel) } },
            { text: stressLevel !== undefined ? `${stressLevel}` : "–" },
          ]}
        />
      ) : null}
      {hasData ? (
        <Widget.Charts.Item
          id="sleep"
          title="Sleep"
          color={Color.Purple}
          min={0}
          points={sleepHours}
          referenceLine={8}
          accessories={[
            { icon: { source: Icon.Moon, tintColor: Color.Purple } },
            { text: latestSleep ? fmtDuration(latestSleep.sleepTimeSeconds) : "–" },
            ...(score !== undefined ? [{ text: { value: `score ${score}`, color: Color.SecondaryText } }] : []),
          ]}
        />
      ) : null}
    </Widget.Charts>
  );
}
