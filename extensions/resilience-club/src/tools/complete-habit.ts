import { Tool } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { fetchHabits, fetchUser, setHabitCompleted } from "../api";
import { getDayKey } from "../dates";
import { withEmoji } from "../emojis";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";

type Input = {
  /**
   * The id of the habit, as returned by the get-today tool. Never guess it.
   */
  habitId: number;
  /**
   * Pass false to uncheck the habit for today. Leave it out, or pass true, to check it off.
   */
  completed?: boolean;
};

async function completeHabit(input: Input) {
  const user = await fetchUser();
  const habit = await setHabitCompleted(input.habitId, getDayKey(user.timeZone), input.completed !== false);

  await refreshMenuBar();

  return { completed: input.completed !== false, id: habit.id, name: habit.name };
}

export const confirmation: Tool.Confirmation<Input> = withAccessToken(oauthService)(async (input: Input) => {
  const habits = await fetchHabits();
  const habit = habits.find((currentHabit) => currentHabit.id === input.habitId);

  if (!habit) {
    throw new Error("This habit was not found. Call get-today to get the ids of today's habits.");
  }

  return {
    info: [{ name: "Habit", value: withEmoji(habit) }],
    message: input.completed === false ? "Uncheck this habit for today?" : "Check off this habit for today?",
  };
});

export default withAccessToken(oauthService)(completeHabit);
