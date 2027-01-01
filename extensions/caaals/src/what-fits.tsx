import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { confirmPlan, getWhatFits, logFromHistory, loggedAtOn, removePlan } from "./api";
import { undoWritten, withReceipt } from "./receipts";
import type { HistoryItem, MealType, WhatFits } from "./types";
import {
  dayOffset,
  formatInt,
  formatMealType,
  getDefaultMeal,
  kcal,
  mealIcon,
  MEALS,
  sumCalories,
  today,
} from "./utils";

type Day = "today" | "tomorrow";

/**
 * What fits: the user's own meals that fit what is left for a meal, today or
 * tomorrow. One can be logged at once or planned for later. A plan counts
 * toward nothing until it is marked eaten.
 */
export default function WhatFitsCommand(props: LaunchProps<{ launchContext: { meal?: string; day?: string } }>) {
  // The menu bar can name the meal and the day (a programme's "choose tomorrow's dinner").
  const [slot, setSlot] = useState<`${Day}:${MealType}`>(() => {
    const asked = props.launchContext;
    const meal = MEALS.find((m) => m === asked?.meal) ?? getDefaultMeal();
    return `${asked?.day === "tomorrow" ? "tomorrow" : "today"}:${meal}`;
  });
  const [day, meal] = slot.split(":") as [Day, MealType];
  const date = day === "today" ? today() : dayOffset(1);

  const {
    data: fits,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise((m: MealType, d: string) => getWhatFits(m, d), [meal, date], { keepPreviousData: false });

  const mealWord = formatMealType(meal).toLowerCase();

  function write(item: HistoryItem, status: "confirmed" | "planned") {
    const planning = status === "planned";
    return withReceipt(
      planning ? "Planning" : "Logging",
      planning ? "Couldn't plan that" : "Couldn't log that",
      async () => {
        // A plan sits at the meal's usual time on its day. A log is now.
        const loggedAt = await loggedAtOn(meal, planning ? date : undefined);
        const entries = await logFromHistory(item, { meal, loggedAt, status });
        revalidate();
        return {
          title: `${planning ? "Planned" : "Logged"} ${item.name}`,
          message: planning
            ? `For ${mealWord}${day === "tomorrow" ? " tomorrow" : ""}. It counts once you've eaten it.`
            : `${kcal(sumCalories(entries))} to ${mealWord}`,
          undo: undoWritten(entries),
          undone: planning ? "Plan removed" : "Removed from your diary",
          after: revalidate,
        };
      },
    );
  }

  function ateIt(plan: WhatFits["plannedForMeal"][number]) {
    return withReceipt("Logging", "Couldn't log that", async () => {
      await confirmPlan(plan.entryId);
      revalidate();
      return { title: `Logged ${plan.name}`, message: `${kcal(plan.calories)} to ${mealWord}` };
    });
  }

  function dropPlan(plan: WhatFits["plannedForMeal"][number]) {
    return withReceipt("Removing", "Couldn't remove that plan", async () => {
      await removePlan(plan.entryId);
      revalidate();
      return { title: "Plan removed" };
    });
  }

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const left = fits ? `${kcal(Math.max(0, fits.remaining.calories))} left${day === "tomorrow" ? " tomorrow" : ""}` : "";
  const aim =
    fits && (fits.state === "ok" || fits.state === "nothing_fits")
      ? `Aiming for about ${kcal(fits.slot.calories)} and ${formatInt(fits.slot.protein)} g of protein at ${mealWord}`
      : fits
        ? `${formatInt(Math.max(0, fits.remaining.protein))} g of protein still to go`
        : "";
  const empty = fits && fits.items.length === 0 && fits.plannedForMeal.length === 0;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter what fits"
      searchBarAccessory={
        <List.Dropdown tooltip="Meal" value={slot} onChange={(value) => setSlot(value as typeof slot)}>
          <List.Dropdown.Section title="Today">
            {MEALS.map((m) => (
              <List.Dropdown.Item key={m} title={formatMealType(m)} value={`today:${m}`} icon={mealIcon(m)} />
            ))}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Tomorrow">
            {MEALS.map((m) => (
              <List.Dropdown.Item
                key={m}
                title={`${formatMealType(m)}, Tomorrow`}
                value={`tomorrow:${m}`}
                icon={mealIcon(m)}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error && !fits ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load what fits"
          description={error.message}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : empty ? (
        <List.EmptyView
          icon={mealIcon(meal)}
          title={fits.state === "no_goal" ? "No Calorie Goal Yet" : left}
          description={emptyCopy(fits.state, day)}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : null}

      {fits && fits.plannedForMeal.length > 0 && (
        <List.Section title="Planned" subtitle={fits.items.length === 0 ? left : undefined}>
          {fits.plannedForMeal.map((plan) => (
            <List.Item
              key={plan.entryId}
              title={plan.name}
              icon={{ source: Icon.Calendar, tintColor: Color.SecondaryText }}
              accessories={[{ text: kcal(plan.calories) }]}
              actions={
                <ActionPanel>
                  {day === "today" && <Action title="Ate It" icon={Icon.Checkmark} onAction={() => ateIt(plan)} />}
                  <Action
                    title="Remove Plan"
                    icon={Icon.XMarkCircle}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => dropPlan(plan)}
                  />
                  {refresh}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {fits && fits.items.length > 0 && (
        <List.Section title={left} subtitle={aim}>
          {fits.items.map((item) => (
            <List.Item
              key={item.key}
              title={item.name}
              subtitle={item.kind === "food" ? undefined : item.foodNames.join(", ")}
              icon={item.kind === "saved_meal" ? Icon.Bookmark : item.kind === "meal" ? Icon.Clock : Icon.Circle}
              keywords={item.kind === "food" ? undefined : item.foodNames}
              accessories={[{ text: `${formatInt(item.protein)} g protein` }, { text: kcal(item.calories) }]}
              actions={
                <ActionPanel>
                  {day === "today" && (
                    <Action
                      title={`Log to ${formatMealType(meal)}`}
                      icon={Icon.Plus}
                      onAction={() => write(item, "confirmed")}
                    />
                  )}
                  <Action
                    title={day === "today" ? `Plan for ${formatMealType(meal)}` : "Plan for Tomorrow"}
                    icon={Icon.Calendar}
                    onAction={() => write(item, "planned")}
                  />
                  {refresh}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

/** The apps' own words for a meal with nothing to suggest. */
function emptyCopy(state: WhatFits["state"], day: Day): string {
  switch (state) {
    case "spent":
      return day === "today"
        ? "You've used up today's budget, so there's nothing left to plan. Tomorrow starts fresh."
        : "Tomorrow's budget is already planned out.";
    case "no_history":
      return "Log a few meals and the ones you actually eat will show up here, ready to plan.";
    case "nothing_fits":
      return "Nothing you've had recently fits what's left for this meal. You could have something lighter than usual.";
    case "no_goal":
      return "Set a calorie goal in Caaals first. Suggestions are sized to what's left of it.";
    default:
      return "";
  }
}
