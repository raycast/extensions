import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
  updateCommandMetadata,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { confirmPlan, getDay, getPlanWeek, getProgrammes, removePlan } from "./api";
import type { DailySummary, PlanWeek, Programme } from "./types";
import {
  calorieTarget,
  formatInt,
  formatMealType,
  kcal,
  mealIcon,
  PlannedMeal,
  plannedMealsOf,
  remainingLine,
  today,
  WEB_APP_URL,
} from "./utils";

/**
 * Which command a programme's "one thing to do now" opens. A target not listed
 * shows its words alone. The meal and the day the action names go with it.
 */
const NUDGE_COMMANDS: Record<string, string> = {
  log_meal: "log-food",
  log_weight: "log-weight",
  what_fits: "what-fits",
};

export default function Today() {
  // quiet: a background refresh cannot show a toast.
  const { data, isLoading, error, revalidate } = useCachedPromise(async () => {
    const [day, week, programmes] = await Promise.all([
      getDay(today(), { quiet: true, includePlanned: true }),
      // The week and the programme are extras: the day still shows without them.
      getPlanWeek({ quiet: true }).catch((): PlanWeek | null => null),
      getProgrammes({ quiet: true }).catch(() => null),
    ]);
    return { day, week, programme: programmes?.active ?? null };
  });

  const day = data?.day;
  const target = day ? calorieTarget(day) : null;
  const consumed = day ? Math.round(day.totals.calories) : null;
  const remaining = target != null && consumed != null ? Math.round(target - consumed) : null;

  const { menuBarStyle } = getPreferenceValues<Preferences.Today>();
  const title =
    consumed == null || menuBarStyle === "icon"
      ? undefined
      : remaining == null
        ? menuBarStyle === "number"
          ? formatInt(consumed)
          : kcal(consumed)
        : menuBarStyle === "number"
          ? formatInt(remaining)
          : remaining >= 0
            ? `${formatInt(remaining)} left`
            : `${formatInt(-remaining)} over`;

  // Running a menu bar command from root search shows nothing, so the numbers
  // are also the command's subtitle there.
  useEffect(() => {
    if (!day || consumed == null) return;
    const line = remainingLine(day);
    updateCommandMetadata({ subtitle: line ? `${line} today` : `${kcal(consumed)} logged today` });
  }, [day, consumed]);

  async function ateIt(plan: PlannedMeal) {
    try {
      await confirmPlan(plan.entryId);
      revalidate();
      await showHUD(`Logged ${plan.name}`);
    } catch {
      await showHUD("Couldn't log that. Please try again.");
    }
  }

  async function dropPlan(plan: PlannedMeal) {
    try {
      await removePlan(plan.entryId);
      revalidate();
      await showHUD("Plan removed");
    } catch {
      await showHUD("Couldn't remove that plan. Please try again.");
    }
  }

  const planned = plannedMealsOf(day);

  return (
    <MenuBarExtra icon="menu-bar.png" title={title} isLoading={isLoading} tooltip="Caaals: what's left today">
      {error && !data ? (
        <>
          <MenuBarExtra.Item title="Can't Reach Caaals" />
          <MenuBarExtra.Item title="Try Again" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
          <MenuBarExtra.Item title="Open Preferences" icon={Icon.Gear} onAction={() => openExtensionPreferences()} />
        </>
      ) : (
        day && (
          <>
            <MenuBarExtra.Section title="Today">
              <MenuBarExtra.Item
                title={caloriesTitle(day)}
                subtitle={budgetNote(day)}
                icon={Icon.Bolt}
                onAction={() => launch("browse-diary")}
              />
              <MenuBarExtra.Item
                title={`Protein: ${amount(day.totals.protein, day.goals.protein, "g")}`}
                subtitle={toGo(day.totals.protein, day.goals.protein)}
                icon={Icon.Circle}
                onAction={() => launch("browse-diary")}
              />
              <MenuBarExtra.Item
                title={`Carbs: ${amount(day.totals.carbs, day.goals.carbs, "g")}`}
                icon={Icon.Circle}
                onAction={() => launch("browse-diary")}
              />
              <MenuBarExtra.Item
                title={`Fat: ${amount(day.totals.fat, day.goals.fat, "g")}`}
                icon={Icon.Circle}
                onAction={() => launch("browse-diary")}
              />
              {day.score?.value != null && (
                <MenuBarExtra.Item
                  title={`Quality: ${day.score.value}`}
                  icon={Icon.Gauge}
                  onAction={() => launch("browse-diary")}
                />
              )}
            </MenuBarExtra.Section>

            {planned.length > 0 && (
              <MenuBarExtra.Section title="Planned">
                {planned.map((plan) => (
                  <MenuBarExtra.Submenu
                    key={plan.entryId}
                    title={`${plan.name} · ${kcal(plan.calories)}`}
                    icon={mealIcon(plan.meal)}
                  >
                    <MenuBarExtra.Item title="Ate It" icon={Icon.Checkmark} onAction={() => ateIt(plan)} />
                    <MenuBarExtra.Item title="Remove Plan" icon={Icon.XMarkCircle} onAction={() => dropPlan(plan)} />
                    <MenuBarExtra.Item title={`Planned for ${formatMealType(plan.meal).toLowerCase()}`} />
                  </MenuBarExtra.Submenu>
                ))}
              </MenuBarExtra.Section>
            )}

            {data.week?.goalSet && (
              <MenuBarExtra.Section title="This Week">
                <MenuBarExtra.Item
                  title={weekTitle(data.week)}
                  subtitle={data.week.streakWeeks > 0 ? `${data.week.streakWeeks}-week streak` : undefined}
                  icon={Icon.Calendar}
                  onAction={() => launch("progress")}
                />
              </MenuBarExtra.Section>
            )}

            {data.programme && <ProgrammeSection programme={data.programme} />}
          </>
        )
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Log Food" icon={Icon.Plus} onAction={() => launch("log-food")} />
        <MenuBarExtra.Item title="Quick Log" icon={Icon.Star} onAction={() => launch("quick-log")} />
        <MenuBarExtra.Item title="What Fits" icon={Icon.Calendar} onAction={() => launch("what-fits")} />
        <MenuBarExtra.Item title="Ask Coach" icon={Icon.SpeechBubble} onAction={() => launch("ask-coach")} />
        <MenuBarExtra.Item title="Browse Diary" icon={Icon.List} onAction={() => launch("browse-diary")} />
        <MenuBarExtra.Item title="Progress" icon={Icon.LineChart} onAction={() => launch("progress")} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Caaals" icon={Icon.Globe} onAction={() => open(WEB_APP_URL)} />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

/** The running programme, in the server's own words, with the one thing worth doing now. */
function ProgrammeSection({ programme }: { programme: Programme }) {
  const { row } = programme;
  const nudge = row.nudge ?? null;
  const command = nudge?.action ? NUDGE_COMMANDS[nudge.action.target] : undefined;
  return (
    <MenuBarExtra.Section title={programme.name}>
      <MenuBarExtra.Item title={row.title} subtitle={row.value} icon={Icon.Flag} onAction={() => open(WEB_APP_URL)} />
      {nudge && <MenuBarExtra.Item title={nudge.text} />}
      {nudge?.action && command && (
        <MenuBarExtra.Item
          title={nudge.action.label}
          icon={Icon.ArrowRight}
          onAction={() =>
            launch(command, {
              ...(nudge.action?.meal ? { meal: nudge.action.meal } : {}),
              ...(nudge.action?.day ? { day: nudge.action.day } : {}),
            })
          }
        />
      )}
    </MenuBarExtra.Section>
  );
}

function caloriesTitle(day: DailySummary): string {
  const target = calorieTarget(day);
  const line = remainingLine(day);
  return target && line
    ? `${line} · ${formatInt(day.totals.calories)} of ${kcal(target)}`
    : `${kcal(day.totals.calories)} eaten`;
}

/** With the weekly budget on: what earlier days of this week moved today's target by. */
function budgetNote(day: DailySummary): string | undefined {
  if (!day.budget) return undefined;
  const shift = Math.round(day.budget.target - day.budget.dailyGoal);
  if (shift === 0) return "Today's budget";
  return shift > 0
    ? `${formatInt(shift)} kcal carried from earlier this week`
    : `${formatInt(-shift)} kcal to balance earlier this week`;
}

function amount(consumed: number, goal: number | null | undefined, unit: string): string {
  return goal ? `${formatInt(consumed)} of ${formatInt(goal)} ${unit}` : `${formatInt(consumed)} ${unit}`;
}

function toGo(consumed: number, goal: number | null | undefined): string | undefined {
  if (!goal) return undefined;
  const left = Math.round(goal - consumed);
  return left > 0 ? `${formatInt(left)} g to go` : "Goal reached";
}

function weekTitle(week: PlanWeek): string {
  if (week.judgedDays === 0) return "No finished days yet this week";
  return `On plan ${week.onPlanDays} of ${week.judgedDays} ${week.judgedDays === 1 ? "day" : "days"}`;
}

async function launch(name: string, context?: Record<string, string>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch {
    // The command may be switched off. There is nothing useful to do about that from the menu bar.
  }
}
