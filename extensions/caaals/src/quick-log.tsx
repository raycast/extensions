import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  addFavorite,
  getFavoriteFoods,
  getRecentFoods,
  getRecentMeals,
  getSavedMeals,
  getUsual,
  logFood,
  logFromHistory,
  logPastMeal,
  logSavedMeal,
  removeFavorite,
} from "./api";
import { undoWritten, withReceipt } from "./receipts";
import type { DiaryEntry, Food, HistoryItem, MealType, RecentMealGroup, SavedMeal } from "./types";
import {
  formatMacros,
  formatMealType,
  formatServingWithQuantity,
  getDefaultMeal,
  getDefaultServing,
  kcal,
  mealIcon,
  MEALS,
  parseNumber,
  plural,
  scaleNutrition,
  sumCalories,
} from "./utils";

type View = "foods" | "meals";

/** What a row logs when a meal is chosen for it. */
type Write = (meal: MealType) => Promise<DiaryEntry[]>;

export default function QuickLog() {
  const [view, setView] = useState<View>("foods");
  const defaultMeal = getDefaultMeal();

  const { data, isLoading, revalidate } = useCachedPromise(async () => {
    const meal = getDefaultMeal();
    const [favorites, recents, savedMeals, recentMeals, usual] = await Promise.all([
      getFavoriteFoods(),
      getRecentFoods(),
      // Newer lists: an account or a server without them still gets its foods.
      getSavedMeals().catch((): SavedMeal[] => []),
      getRecentMeals().catch((): RecentMealGroup[] => []),
      getUsual(meal).catch((): HistoryItem[] => []),
    ]);
    const favoriteIds = new Set(favorites.map((f) => f.id));
    const savedIds = new Set(savedMeals.map((m) => m.id));
    return {
      favorites,
      recents: recents.filter((f) => !favoriteIds.has(f.id)),
      savedMeals,
      // A past meal that is also a saved meal is listed once, as the saved meal.
      recentMeals: recentMeals.filter((m) => !m.savedMealId || !savedIds.has(m.savedMealId)),
      usualFoods: usual.filter((item) => item.kind === "food"),
      usualMeals: usual.filter((item) => item.kind !== "food"),
    };
  });

  /** Log it, and end on a receipt whose Undo takes exactly these entries back. */
  function log(name: string, write: Write, meal: MealType) {
    return withReceipt("Logging", "Couldn't log that", async () => {
      const entries = await write(meal);
      revalidate();
      return {
        title: `Logged ${name}`,
        message: `${kcal(sumCalories(entries))} to ${formatMealType(meal).toLowerCase()}`,
        undo: undoWritten(entries),
        undone: "Removed from your diary",
        after: revalidate,
      };
    });
  }

  function toggleFavorite(food: Food, isFavorite: boolean) {
    return withReceipt("Saving", "Couldn't save that", async () => {
      await (isFavorite ? removeFavorite(food.id) : addFavorite(food));
      revalidate();
      return {
        title: isFavorite ? "Removed from Favorites" : "Added to Favorites",
        undo: () => (isFavorite ? addFavorite(food) : removeFavorite(food.id)),
        after: revalidate,
      };
    });
  }

  const logActions = (name: string, write: Write) => (
    <>
      <Action
        title={`Log to ${formatMealType(defaultMeal)}`}
        icon={Icon.Plus}
        onAction={() => log(name, write, defaultMeal)}
      />
      <ActionPanel.Submenu title="Log to Another Meal" icon={Icon.Calendar}>
        {MEALS.map((m) => (
          <Action key={m} title={formatMealType(m)} icon={mealIcon(m)} onAction={() => log(name, write, m)} />
        ))}
      </ActionPanel.Submenu>
    </>
  );

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const foodRow = (food: Food, isFavorite: boolean) => {
    const serving = getDefaultServing(food);
    const scaled = scaleNutrition(food.nutrition, serving, 1);
    const now = () => new Date().toISOString();
    return (
      <List.Item
        key={`${isFavorite ? "fav" : "recent"}-${food.id}`}
        title={food.name}
        subtitle={food.brand ?? serving.description}
        icon={isFavorite ? Icon.Star : Icon.Clock}
        keywords={food.brand ? [food.brand] : undefined}
        accessories={[
          { text: formatMacros(scaled), tooltip: `For ${serving.description}` },
          { text: kcal(scaled.calories) },
        ]}
        actions={
          <ActionPanel>
            {logActions(food.name, async (meal) => [
              await logFood(food, { servingId: serving.id, quantity: 1, meal, loggedAt: now() }),
            ])}
            <Action.Push
              title="Change the Amount and Log"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<AdjustAndLog food={food} onLogged={revalidate} />}
            />
            <Action
              title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
              icon={isFavorite ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={() => toggleFavorite(food, isFavorite)}
            />
            {refresh}
          </ActionPanel>
        }
      />
    );
  };

  /** Something the user usually has for this meal: logged at the amount last used. */
  const usualRow = (item: HistoryItem) => (
    <List.Item
      key={`usual-${item.key}`}
      title={item.name}
      subtitle={
        item.kind === "food"
          ? formatServingWithQuantity(
              item.food.servings.find((s) => s.id === item.servingId) ?? getDefaultServing(item.food),
              item.quantity,
            )
          : item.foodNames.join(", ")
      }
      icon={Icon.Repeat}
      accessories={[{ text: `${Math.round(item.protein)} g protein` }, { text: kcal(item.calories) }]}
      actions={
        <ActionPanel>
          {logActions(item.name, (meal) => logFromHistory(item, { meal, loggedAt: new Date().toISOString() }))}
          {refresh}
        </ActionPanel>
      }
    />
  );

  const mealRow = (key: string, name: string, foods: string[], calories: number, icon: Icon, write: Write) => (
    <List.Item
      key={key}
      title={name}
      subtitle={foods.join(", ")}
      icon={icon}
      keywords={foods}
      accessories={[{ text: plural(foods.length, "food") }, { text: kcal(calories) }]}
      actions={
        <ActionPanel>
          {logActions(name, write)}
          {refresh}
        </ActionPanel>
      }
    />
  );

  const usualTitle = `Your Usual ${formatMealType(defaultMeal)}`;
  const nothing =
    data !== undefined &&
    (view === "foods"
      ? data.usualFoods.length + data.favorites.length + data.recents.length === 0
      : data.usualMeals.length + data.savedMeals.length + data.recentMeals.length === 0);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={view === "foods" ? "Filter your foods" : "Filter your meals"}
      searchBarAccessory={
        <List.Dropdown tooltip="Foods or Meals" storeValue onChange={(value) => setView(value as View)}>
          <List.Dropdown.Item title="Foods" value="foods" />
          <List.Dropdown.Item title="Meals" value="meals" />
        </List.Dropdown>
      }
    >
      {nothing && (
        <List.EmptyView
          title={view === "foods" ? "No Foods Yet" : "No Meals Yet"}
          description={
            view === "foods"
              ? "Foods you log in Caaals show up here, ready to log again."
              : "Meals you log or save in Caaals show up here, ready to log again."
          }
        />
      )}
      {data && view === "foods" && (
        <>
          <List.Section title={usualTitle}>{data.usualFoods.map(usualRow)}</List.Section>
          <List.Section title="Favorites">{data.favorites.map((f) => foodRow(f, true))}</List.Section>
          <List.Section title="Recents">{data.recents.map((f) => foodRow(f, false))}</List.Section>
        </>
      )}
      {data && view === "meals" && (
        <>
          <List.Section title={usualTitle}>{data.usualMeals.map(usualRow)}</List.Section>
          <List.Section title="Saved Meals">
            {data.savedMeals.map((m) =>
              mealRow(
                `saved-${m.id}`,
                m.name,
                m.items.map((item) => item.food.name),
                m.totalCalories,
                Icon.Bookmark,
                async (meal) => (await logSavedMeal(m.id, { meal, loggedAt: new Date().toISOString() })).entries,
              ),
            )}
          </List.Section>
          <List.Section title="Recent Meals">
            {data.recentMeals.map((m) =>
              mealRow(
                `past-${m.id}`,
                m.name,
                m.foodNames,
                m.totalCalories,
                Icon.Clock,
                async (meal) => (await logPastMeal(m.id, { meal, loggedAt: new Date().toISOString() })).entries,
              ),
            )}
          </List.Section>
        </>
      )}
    </List>
  );
}

function AdjustAndLog({ food, onLogged }: { food: Food; onLogged: () => void }) {
  const { pop } = useNavigation();
  const [quantityError, setQuantityError] = useState<string | undefined>();
  const servings = food.servings.length > 0 ? food.servings : [getDefaultServing(food)];

  async function handleSubmit(values: { quantity: string; servingId: string; meal: MealType }) {
    const quantity = parseNumber(values.quantity);
    if (Number.isNaN(quantity) || quantity <= 0 || quantity > 100) {
      setQuantityError("Enter a number up to 100");
      return;
    }

    const serving = servings.find((s) => s.id === values.servingId) ?? servings[0]!;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Logging" });
    const done = await withReceipt(
      "Logging",
      "Couldn't log that",
      async () => {
        const entry = await logFood(food, {
          servingId: serving.id,
          quantity,
          meal: values.meal,
          loggedAt: new Date().toISOString(),
        });
        onLogged();
        return {
          title: `Logged ${food.name}`,
          message: `${kcal(entry.nutrition.calories)} to ${formatMealType(values.meal).toLowerCase()}`,
          undo: undoWritten([entry]),
          undone: "Removed from your diary",
          after: onLogged,
        };
      },
      toast,
    );
    if (done) pop();
  }

  return (
    <Form
      navigationTitle={food.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log" icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Food" text={`${food.name}${food.brand ? ` (${food.brand})` : ""}`} />
      <Form.TextField
        id="quantity"
        title="Amount"
        defaultValue="1"
        error={quantityError}
        onChange={() => {
          if (quantityError) setQuantityError(undefined);
        }}
      />
      <Form.Dropdown id="servingId" title="Serving">
        {servings.map((s) => (
          <Form.Dropdown.Item key={s.id} value={s.id} title={s.description} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="meal" title="Meal" defaultValue={getDefaultMeal()}>
        {MEALS.map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={formatMealType(m)} icon={mealIcon(m)} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
