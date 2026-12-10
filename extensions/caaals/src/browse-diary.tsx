import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  addFavorite,
  confirmPlan,
  copyMeal,
  deleteDiaryEntry,
  getDay,
  getDiarySummary,
  logFood,
  removePlan,
  restoreDiaryEntry,
  updateDiaryEntry,
} from "./api";
import { undoWritten, withReceipt } from "./receipts";
import type { DailySummary, DiaryEntry, FoodEntry, MealType } from "./types";
import {
  calorieTarget,
  dayOffset,
  daysAgo,
  entryServing,
  formatDay,
  formatInt,
  formatMealType,
  formatServingWithQuantity,
  getDefaultServing,
  hasFood,
  kcal,
  mealColor,
  mealIcon,
  MEALS,
  parseNumber,
  PlannedMeal,
  plannedMealsOf,
  sumCalories,
  today,
} from "./utils";

const RANGES = [
  { value: "7", title: "Last 7 Days" },
  { value: "14", title: "Last 14 Days" },
  { value: "30", title: "Last 30 Days" },
];

export default function BrowseDiary() {
  const [range, setRange] = useState("7");

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (days: string) => {
      const [summaries, todayWithPlans, tomorrowWithPlans] = await Promise.all([
        getDiarySummary(daysAgo(Number(days) - 1), today()),
        // Plans are only ever read where they are asked for. A range never carries them.
        getDay(today(), { includePlanned: true }).catch(() => null),
        getDay(dayOffset(1), { includePlanned: true }).catch(() => null),
      ]);
      return {
        // Newest first, skip empty days.
        days: summaries.filter((d) => d.entries.length > 0).reverse(),
        planned: [...plannedMealsOf(todayWithPlans), ...plannedMealsOf(tomorrowWithPlans)],
      };
    },
    [range],
  );

  function ateIt(plan: PlannedMeal) {
    return withReceipt("Logging", "Couldn't log that", async () => {
      await confirmPlan(plan.entryId);
      revalidate();
      return { title: `Logged ${plan.name}`, message: `${kcal(plan.calories)} to ${plan.meal}` };
    });
  }

  function dropPlan(plan: PlannedMeal) {
    return withReceipt("Removing", "Couldn't remove that plan", async () => {
      await removePlan(plan.entryId);
      revalidate();
      return { title: "Plan removed" };
    });
  }

  function handleDelete(entry: DiaryEntry) {
    return withReceipt("Deleting", "Couldn't delete that", async () => {
      await deleteDiaryEntry(entry.id);
      revalidate();
      return {
        title: hasFood(entry) ? `Deleted ${entry.food.name}` : "Deleted",
        undo: async () => {
          await restoreDiaryEntry(entry.id);
        },
        undone: "Back in your diary",
        after: revalidate,
      };
    });
  }

  function handleConfirm(entry: FoodEntry) {
    return withReceipt("Confirming", "Couldn't confirm that", async () => {
      await updateDiaryEntry(entry.id, { status: "confirmed" });
      revalidate();
      return { title: `Confirmed ${entry.food.name}`, message: "It counts toward your day now." };
    });
  }

  function handleChangeMeal(entry: FoodEntry, meal: MealType) {
    return withReceipt("Moving", "Couldn't move that", async () => {
      await updateDiaryEntry(entry.id, { meal });
      revalidate();
      return {
        title: `Moved to ${formatMealType(meal).toLowerCase()}`,
        undo: async () => {
          await updateDiaryEntry(entry.id, { meal: entry.meal });
        },
        undone: `Back in ${formatMealType(entry.meal).toLowerCase()}`,
        after: revalidate,
      };
    });
  }

  function handleLogAgain(entry: FoodEntry) {
    return withReceipt("Logging", "Couldn't log that", async () => {
      const logged = await logFood(entry.food, {
        servingId: entry.servingId,
        quantity: entry.quantity,
        meal: entry.meal,
        loggedAt: new Date().toISOString(),
        // The numbers this entry has, so a corrected entry is logged again corrected.
        nutrition: entry.nutrition,
      });
      revalidate();
      return {
        title: `Logged ${entry.food.name} today`,
        message: `${kcal(logged.nutrition.calories)} to ${formatMealType(entry.meal).toLowerCase()}`,
        undo: undoWritten([logged]),
        undone: "Removed from your diary",
        after: revalidate,
      };
    });
  }

  function handleCopyMealToToday(date: string, meal: MealType) {
    return withReceipt("Copying", "Couldn't copy that", async () => {
      const copies = await copyMeal({ fromDate: date, toDate: today(), meal });
      revalidate();
      return {
        title: `Copied ${formatMealType(meal).toLowerCase()} to today`,
        message: kcal(sumCalories(copies)),
        undo: undoWritten(copies),
        undone: "Removed from your diary",
        after: revalidate,
      };
    });
  }

  function handleAddFavorite(entry: FoodEntry) {
    return withReceipt("Saving", "Couldn't save that", async () => {
      await addFavorite(entry.food);
      return { title: "Added to Favorites" };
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
  const days = data?.days;
  const planned = data?.planned ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter your diary"
      searchBarAccessory={
        <List.Dropdown tooltip="How Far Back" storeValue onChange={setRange}>
          {RANGES.map((r) => (
            <List.Dropdown.Item key={r.value} title={r.title} value={r.value} />
          ))}
        </List.Dropdown>
      }
    >
      {error && days === undefined && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Can't Reach Caaals"
          description={error.message}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      )}

      {days !== undefined && days.length === 0 && planned.length === 0 && (
        <List.EmptyView
          title="Nothing Logged"
          description={`You haven't logged anything in the last ${range} days.`}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      )}

      {planned.length > 0 && (
        <List.Section title="Planned" subtitle="Counts once you've eaten it">
          {planned.map((plan) => (
            <List.Item
              key={plan.entryId}
              title={plan.name}
              subtitle={plan.date === today() ? undefined : formatDay(plan.date)}
              icon={{ source: Icon.Calendar, tintColor: Color.SecondaryText }}
              keywords={[plan.meal, "planned"]}
              accessories={[
                { text: kcal(plan.calories) },
                { tag: { value: formatMealType(plan.meal), color: mealColor(plan.meal) } },
              ]}
              actions={
                <ActionPanel>
                  {plan.date === today() && (
                    <Action title="Ate It" icon={Icon.Checkmark} onAction={() => ateIt(plan)} />
                  )}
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

      {days?.map((summary) => (
        <List.Section key={summary.date} title={formatDay(summary.date)} subtitle={sectionSubtitle(summary)}>
          {summary.entries.map((entry) =>
            hasFood(entry) ? (
              <List.Item
                key={entry.id}
                title={entry.food.name}
                subtitle={formatServingWithQuantity(entryServing(entry), entry.quantity)}
                keywords={[entry.meal]}
                accessories={[
                  ...(entry.status === "needs_confirmation"
                    ? [{ tag: { value: "Needs a look", color: Color.Yellow } }]
                    : []),
                  ...(entry.status === "analyzing"
                    ? [{ tag: { value: "Analyzing", color: Color.SecondaryText } }]
                    : []),
                  { text: kcal(entry.nutrition.calories) },
                  { tag: { value: formatMealType(entry.meal), color: mealColor(entry.meal) } },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push title="Show Details" icon={Icon.Eye} target={<EntryDetail entry={entry} />} />
                    {entry.status === "needs_confirmation" && (
                      <Action title="Confirm" icon={Icon.CheckCircle} onAction={() => handleConfirm(entry)} />
                    )}
                    <Action.Push
                      title="Change Amount"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<ChangeAmount entry={entry} onChanged={revalidate} />}
                    />
                    <Action
                      title="Log Again Today"
                      icon={Icon.Plus}
                      shortcut={{ modifiers: ["cmd"], key: "l" }}
                      onAction={() => handleLogAgain(entry)}
                    />
                    <ActionPanel.Submenu
                      title="Change Meal"
                      icon={Icon.Calendar}
                      shortcut={{ modifiers: ["cmd"], key: "m" }}
                    >
                      {MEALS.filter((m) => m !== entry.meal).map((m) => (
                        <Action
                          key={m}
                          title={formatMealType(m)}
                          icon={mealIcon(m)}
                          onAction={() => handleChangeMeal(entry, m)}
                        />
                      ))}
                    </ActionPanel.Submenu>
                    {summary.date !== today() && (
                      <Action
                        title={`Copy ${formatMealType(entry.meal)} to Today`}
                        icon={Icon.Duplicate}
                        shortcut={Keyboard.Shortcut.Common.Duplicate}
                        onAction={() => handleCopyMealToToday(summary.date, entry.meal)}
                      />
                    )}
                    <Action
                      title="Add to Favorites"
                      icon={Icon.Star}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                      onAction={() => handleAddFavorite(entry)}
                    />
                    <Action
                      title="Copy Nutrition"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => copyNutrition(entry)}
                    />
                    {refresh}
                    <Action
                      title="Delete"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDelete(entry)}
                    />
                  </ActionPanel>
                }
              />
            ) : (
              // An entry that came without its food: only what is known is drawn, and it can still be deleted.
              <List.Item
                key={entry.id}
                title={entry.analysisText || "Analyzing"}
                keywords={[entry.meal]}
                accessories={[
                  { tag: { value: "Analyzing", color: Color.SecondaryText } },
                  { tag: { value: formatMealType(entry.meal), color: mealColor(entry.meal) } },
                ]}
                actions={
                  <ActionPanel>
                    {refresh}
                    <Action
                      title="Delete"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDelete(entry)}
                    />
                  </ActionPanel>
                }
              />
            ),
          )}
        </List.Section>
      ))}
    </List>
  );
}

function sectionSubtitle(summary: DailySummary): string {
  // The day's own target: the weekly budget's when it is on, else the goal.
  const target = calorieTarget(summary);
  const calories = target ? `${formatInt(summary.totals.calories)} of ${kcal(target)}` : kcal(summary.totals.calories);
  const score = summary.score?.value != null ? ` · Quality ${summary.score.value}` : "";
  return `${calories}${score}`;
}

async function copyNutrition(entry: FoodEntry) {
  const n = entry.nutrition;
  await Clipboard.copy(`${entry.food.name}: ${n.calories} kcal | P: ${n.protein}g | C: ${n.carbs}g | F: ${n.fat}g`);
  await showToast({ style: Toast.Style.Success, title: "Copied" });
}

/** Change how much of a food was eaten. The numbers are worked out again by Caaals. */
function ChangeAmount({ entry, onChanged }: { entry: FoodEntry; onChanged: () => void }) {
  const { pop } = useNavigation();
  const [quantityError, setQuantityError] = useState<string | undefined>();
  const servings = entry.food.servings.length > 0 ? entry.food.servings : [getDefaultServing(entry.food)];

  async function handleSubmit(values: { quantity: string; servingId: string }) {
    const quantity = parseNumber(values.quantity);
    if (Number.isNaN(quantity) || quantity <= 0 || quantity > 100) {
      setQuantityError("Enter a number up to 100");
      return;
    }
    if (quantity === entry.quantity && values.servingId === entry.servingId) {
      pop();
      return;
    }
    const done = await withReceipt("Saving", "Couldn't change that", async () => {
      const updated = await updateDiaryEntry(entry.id, { quantity, servingId: values.servingId });
      onChanged();
      return {
        title: `Changed ${entry.food.name}`,
        message: `${kcal(updated.nutrition.calories)} now, ${kcal(entry.nutrition.calories)} before`,
        undo: async () => {
          await updateDiaryEntry(entry.id, { quantity: entry.quantity, servingId: entry.servingId });
        },
        undone: "Back to what it was",
        after: onChanged,
      };
    });
    if (done) pop();
  }

  return (
    <Form
      navigationTitle={entry.food.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Food" text={`${entry.food.name}${entry.food.brand ? ` (${entry.food.brand})` : ""}`} />
      <Form.TextField
        id="quantity"
        title="Amount"
        defaultValue={String(entry.quantity)}
        error={quantityError}
        onChange={() => {
          if (quantityError) setQuantityError(undefined);
        }}
      />
      <Form.Dropdown id="servingId" title="Serving" defaultValue={entryServing(entry).id}>
        {servings.map((s) => (
          <Form.Dropdown.Item key={s.id} value={s.id} title={s.description} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

function EntryDetail({ entry }: { entry: FoodEntry }) {
  const { food, nutrition: n, meal } = entry;

  const markdown = `# ${food.name}${food.brand ? ` (${food.brand})` : ""}${
    entry.status === "needs_confirmation"
      ? "\n\n> This one needs a look. It doesn't count toward your day until you confirm it."
      : ""
  }`;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Calories" text={kcal(n.calories)} />
          <Detail.Metadata.Label title="Protein" text={`${n.protein} g`} />
          <Detail.Metadata.Label title="Carbs" text={`${n.carbs} g`} />
          <Detail.Metadata.Label title="Fat" text={`${n.fat} g`} />
          <Detail.Metadata.Label title="Fiber" text={`${n.fiber} g`} />
          <Detail.Metadata.Label title="Sugar" text={`${n.sugar} g`} />
          <Detail.Metadata.Label title="Sodium" text={`${n.sodium} mg`} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Amount" text={formatServingWithQuantity(entryServing(entry), entry.quantity)} />
          <Detail.Metadata.TagList title="Meal">
            <Detail.Metadata.TagList.Item text={formatMealType(meal)} color={mealColor(meal)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Logged" text={new Date(entry.loggedAt).toLocaleString()} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Copy Nutrition" icon={Icon.Clipboard} onAction={() => copyNutrition(entry)} />
        </ActionPanel>
      }
    />
  );
}
