import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { getAbsences, getMealsDashboard } from "../lib/api/meals";
import { mealsAccountKey } from "../lib/meals/drafts";
import { eatClock, eatToday, MEALS_TIME_ZONE, nextOpeningForWeek, submissionDeadline } from "../lib/meals/planning";
import { loadMealPlanningState, type MealPlanningState } from "../lib/meals/service";
import type { MealsDashboard } from "../lib/meals/schemas";
import { openWidgetCommand, useWidgetData } from "./shared";

const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: MEALS_TIME_ZONE, weekday: "short" });

function dayAndTime(instant: string) {
  const date = new Date(instant);
  return Number.isFinite(date.getTime()) ? `${weekday.format(date)} ${eatClock(instant)} EAT` : undefined;
}

function planningSummary(dashboard: MealsDashboard, state: MealPlanningState) {
  const window = dashboard.windowStatus;
  if (state === "submitted") return "Plan submitted";
  if (!window.userAvailable) return "Away for planning week";
  if (state === "waiting") return "Waiting for menu";

  const draft = state === "draft";
  if (window.canSubmit) {
    const grace = window.phase === "GRACE" && !window.overrideActive;
    const cutoff = dayAndTime(grace ? window.graceClosesAt : submissionDeadline(window));
    if (cutoff) return `${grace ? "Grace ends" : draft ? "Draft due" : "Plan due"} ${cutoff}`;
    return draft ? "Draft ready to review" : "Ready to plan";
  }

  const opening = nextOpeningForWeek(window, dashboard.nextWeekPlan?.week_start);
  if (opening) return `${draft ? "Draft saved · Opens" : "Planning opens"} ${dayAndTime(opening.toISOString())}`;
  return draft ? "Draft saved · Window closed" : "Planning closed";
}

async function loadLunchAndPlan(subject: string) {
  const today = eatToday();
  const date = new Date(`${today}T00:00:00Z`);
  const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
  const [dashboard, absenceResult] = await Promise.all([
    getMealsDashboard(),
    weekend ? Promise.resolve([]) : getAbsences(today, today).catch(() => undefined),
  ]);
  const state = await loadMealPlanningState(dashboard, mealsAccountKey(subject)).catch(() => undefined);
  const selection = dashboard.myCurrentSelection;
  const day = selection ? (date.getTime() - Date.parse(selection.week_start.slice(0, 10))) / 86_400_000 + 1 : 0;
  const choice = selection?.items.find((item) => item.day === day);

  let title = "No saved lunch";
  if (absenceResult?.length) title = "Absence reported";
  else if (weekend) title = "Weekend";
  else if (choice?.main_name) title = [choice.main_name, choice.side_name].filter(Boolean).join(" · ");
  else if (choice) title = "Lunch skipped";

  return {
    title,
    subtitle: state ? planningSummary(dashboard, state) : "Plan status unavailable",
    hasDraft: state === "draft",
  };
}

export default function LunchAndMealPlan() {
  const { data, isLoading, error, needsSignIn, accessDenied, revalidate } = useWidgetData(loadLunchAndPlan, 30);
  const meal = error ? undefined : data?.data;
  const title = needsSignIn
    ? "Connect to iPF OS"
    : accessDenied
      ? "Meals access required"
      : (meal?.title ?? "Couldn’t load meals");
  const subtitle = needsSignIn
    ? "Sign in to see your meals"
    : accessDenied
      ? "Open My Meals for details"
      : "Refresh to try again";
  const mealsAction = (
    <Action
      title={needsSignIn ? "Connect Account" : "Open My Meals"}
      icon={needsSignIn ? Icon.Key : Icon.Mug}
      onAction={() => openWidgetCommand("my-meals")}
    />
  );
  const plannerAction = (
    <Action
      title={meal?.hasDraft ? "Review Meal Draft" : "Plan My Meals"}
      icon={Icon.Calendar}
      onAction={() => openWidgetCommand("plan-my-meals", { review: meal?.hasDraft === true })}
    />
  );
  const actions = (
    <ActionPanel>
      {mealsAction}
      {meal && plannerAction}
      <Action title="Refresh Meals" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
      {meal && !isLoading && <Widget.List.Item title={title} icon={Icon.Mug} />}
      <Widget.List.Item
        id="my-meals"
        title={!meal && !isLoading ? title : "My Meals"}
        subtitle={!meal && !isLoading ? subtitle : undefined}
        icon={{
          value: { source: { light: "extension-icon.png", dark: "extension-icon@dark.png" } },
          tooltip: needsSignIn ? "Connect to iPF OS" : "Open My Meals",
        }}
        accessories={[{ icon: Icon.ArrowNe }]}
        actions={actions}
      />
      {meal && !isLoading && (
        <Widget.List.Item
          id="meal-plan"
          title={meal.subtitle}
          icon={Icon.Calendar}
          actions={<ActionPanel>{plannerAction}</ActionPanel>}
        />
      )}
    </Widget.List>
  );
}
