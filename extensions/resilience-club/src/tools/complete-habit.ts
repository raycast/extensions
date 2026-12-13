import { withAccessToken } from "@raycast/utils";
import { fetchUser, setHabitCompleted } from "../api";
import { getDayKey } from "../dates";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";

type Input = {
  habitId: number;
  completed?: boolean;
};

async function completeHabit(input: Input) {
  const user = await fetchUser();
  const habit = await setHabitCompleted(input.habitId, getDayKey(user.timeZone), input.completed !== false);

  await refreshMenuBar();

  return { completed: input.completed !== false, id: habit.id, name: habit.name };
}

export default withAccessToken(oauthService)(completeHabit);
