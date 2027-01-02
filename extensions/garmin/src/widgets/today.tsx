import { Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { daysAgo, fmtDuration, getSleep, getSummaries, garminGet, isoDate, sleepScore } from "../lib/garmin";
import { GarminEmptyState, primaryActions } from "../lib/ui";

type Today = {
  totalSteps?: number;
  dailyStepGoal?: number;
  restingHeartRate?: number;
  averageStressLevel?: number;
  bodyBatteryMostRecentValue?: number;
};

async function load() {
  const today = isoDate(new Date());
  const [summary, sleep, recent] = await Promise.all([
    garminGet<Today>("/usersummary-service/usersummary/daily", { calendarDate: today }),
    getSleep(isoDate(daysAgo(2)), today),
    getSummaries(isoDate(daysAgo(2)), today),
  ]);
  const lastSleep = [...sleep]
    .filter((d) => d.sleepTimeSeconds)
    .sort((a, b) => b.calendarDate.localeCompare(a.calendarDate))[0];
  const lastHr = [...recent].reverse().find((d) => d.heartRate?.restingValue)?.heartRate?.restingValue;
  return { summary, lastSleep, restingHr: summary.restingHeartRate ?? lastHr };
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

function stressColor(level: number) {
  if (level < 26) return Color.Blue;
  if (level < 51) return Color.Yellow;
  if (level < 76) return Color.Orange;
  return Color.Red;
}

export default function TodayRings() {
  const { data, isLoading, error, revalidate } = useCachedPromise(load, [], { onError: () => {} });
  const s = data?.summary;
  const sleep = data?.lastSleep;
  const score = sleepScore(sleep);
  const stress = s?.averageStressLevel && s.averageStressLevel > 0 ? s.averageStressLevel : undefined;
  const hr = data?.restingHr;

  return (
    <Widget.Gauges isLoading={isLoading} actions={primaryActions(error, revalidate)}>
      <GarminEmptyState error={error} />
      {data ? (
        <Widget.Gauges.Item
          id="steps"
          title="Steps"
          subtitle={s?.dailyStepGoal ? `Goal ${s.dailyStepGoal.toLocaleString("en-US")}` : undefined}
          icon={{ source: Icon.Footprints, tintColor: Color.Green }}
          color={Color.Green}
          fraction={s?.dailyStepGoal ? clamp((s.totalSteps ?? 0) / s.dailyStepGoal) : undefined}
          value={s?.totalSteps !== undefined ? compact(s.totalSteps) : undefined}
          tooltip={`${(s?.totalSteps ?? 0).toLocaleString("en-US")} steps today`}
        />
      ) : null}
      {data ? (
        <Widget.Gauges.Item
          id="heart"
          title="Resting HR"
          subtitle="bpm"
          icon={{ source: Icon.Heart, tintColor: Color.Red }}
          color={Color.Red}
          // Map 40–100 bpm onto the ring so lower (fitter) readings look calmer.
          fraction={hr ? clamp((hr - 40) / 60) : undefined}
          value={hr ? String(hr) : "–"}
        />
      ) : null}
      {data ? (
        <Widget.Gauges.Item
          id="stress"
          title="Stress"
          subtitle="avg today"
          icon={{ source: Icon.BoltDisabled, tintColor: stress ? stressColor(stress) : Color.SecondaryText }}
          color={stress ? stressColor(stress) : Color.SecondaryText}
          fraction={stress ? clamp(stress / 100) : undefined}
          value={stress ? String(stress) : "–"}
        />
      ) : null}
      {data ? (
        <Widget.Gauges.Item
          id="sleep"
          title="Sleep"
          subtitle={sleep ? fmtDuration(sleep.sleepTimeSeconds) : undefined}
          icon={{ source: Icon.Moon, tintColor: Color.Purple }}
          color={Color.Purple}
          fraction={
            score !== undefined
              ? clamp(score / 100)
              : sleep?.sleepTimeSeconds
                ? clamp(sleep.sleepTimeSeconds / (8 * 3600))
                : undefined
          }
          value={score !== undefined ? String(score) : sleep ? fmtDuration(sleep.sleepTimeSeconds) : "–"}
        />
      ) : null}
    </Widget.Gauges>
  );
}

function compact(n: number) {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString("en-US");
}
