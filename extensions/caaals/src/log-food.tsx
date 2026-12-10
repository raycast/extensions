import { Action, ActionPanel, Form, Icon, LaunchProps, useNavigation } from "@raycast/api";
import { useState } from "react";
import { MealReview } from "./components/MealReview";
import type { MealType } from "./types";
import { dateOf, formatDate, formatMealType, getDefaultMeal, mealIcon, MEALS, today } from "./utils";

export default function LogFood(
  props: LaunchProps<{ arguments: Arguments.LogFood; launchContext: { meal?: string } }>,
) {
  // Launched from the menu bar, there may be no arguments at all.
  const initialDescription = props.arguments?.description?.trim();
  // The menu bar can name the meal (a programme's "log your lunch").
  const asked = props.launchContext?.meal;
  const meal = MEALS.find((m) => m === asked);

  // Typed straight into root search: skip the form.
  if (initialDescription) {
    return (
      <MealReview
        source={{ kind: "text", description: initialDescription }}
        meal={meal ?? getDefaultMeal()}
        form={(start) => <LogFoodForm description={start.blank ? undefined : initialDescription} meal={start.meal} />}
      />
    );
  }

  return <LogFoodForm meal={meal} />;
}

/**
 * `meal` and `day` are what the form opens on: coming back from the review to
 * say it another way keeps the meal and the day that were chosen.
 */
function LogFoodForm({ description: initial, meal, day }: { description?: string; meal?: MealType; day?: string }) {
  const { push } = useNavigation();
  const [descriptionError, setDescriptionError] = useState<string | undefined>();
  const [dayError, setDayError] = useState<string | undefined>();

  function handleSubmit(values: { description: string; meal: MealType; day: Date | null }) {
    const description = values.description.trim();
    if (description.length < 2) {
      setDescriptionError("Say what you ate");
      return;
    }
    const day = values.day ? formatDate(values.day) : today();
    if (day > today()) {
      setDayError("Choose today or an earlier day");
      return;
    }
    push(
      <MealReview
        source={{ kind: "text", description }}
        meal={values.meal}
        date={day}
        form={(start) => (
          <LogFoodForm description={start.blank ? undefined : description} meal={start.meal} day={day} />
        )}
      />,
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Analyze" icon={Icon.Wand} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="description"
        title="What did you eat?"
        placeholder="2 eggs, toast with butter and a coffee"
        defaultValue={initial}
        error={descriptionError}
        onChange={() => {
          if (descriptionError) setDescriptionError(undefined);
        }}
      />
      <Form.Dropdown id="meal" title="Meal" defaultValue={meal ?? getDefaultMeal()}>
        {MEALS.map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={formatMealType(m)} icon={mealIcon(m)} />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        id="day"
        title="Day"
        type={Form.DatePicker.Type.Date}
        defaultValue={day ? dateOf(day) : new Date()}
        max={new Date()}
        error={dayError}
        onChange={() => {
          if (dayError) setDayError(undefined);
        }}
      />
      <Form.Description text="Each food is logged on its own, grouped as one meal." />
    </Form>
  );
}
