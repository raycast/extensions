import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { triggerMenuBarRefresh } from "../hooks/useMenuBarConfig";
import { requireWritableText, safeText } from "../lib/e2ee";
import { getLocalTimeZone } from "../lib/dates";

type Input = {
  /** Habit ID from get-habits */
  habitId: string;
  /** State to log: done, tiny, skipped, or clear */
  state?: "done" | "tiny" | "skipped" | "clear";
  /** For countable amount habits: increment by this amount */
  amount?: number;
  /** Optional check-in note */
  note?: string;
  /** Optional date YYYY-MM-DD (defaults to today) */
  date?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Log habit ${input.habitId} as ${input.amount ? `+${input.amount}` : (input.state ?? "done")}?`,
});

export default async function logHabitTool(input: Input) {
  const client = getOpenTodoClient();
  if (input.note) requireWritableText(await client.getMe());
  const res = await client.logHabit(input.habitId, {
    ...(input.amount !== undefined
      ? { amount: input.amount }
      : { state: input.state ?? "done" }),
    ...(input.note ? { note: input.note } : {}),
    ...(input.date ? { date: input.date } : {}),
    timezone: getLocalTimeZone(),
  });
  triggerMenuBarRefresh();
  return {
    id: res.habit.id,
    title: safeText(res.habit.untrusted_text.title),
    streak: res.habit.streak,
    strength: Math.round(res.habit.strength),
  };
}
