import { getPreferenceValues, Tool } from "@raycast/api";
import { createObjective } from "../lib/sunsama-client";
import { dayOrToday } from "../lib/date";
import { parseWeekStart, weekStart } from "../lib/week";

type Input = {
  /** The objective's title. */
  title: string;
  /** Any day in the week it is for, as YYYY-MM-DD. Leave empty for this week. */
  day?: string;
  /** Notes in Markdown. */
  notes?: string;
  /** The channel name to file it under. Use the exact name from get-channels. */
  channel?: string;
};

/** The first day of the week the objective goes in. */
function targetWeek(input: Input): string {
  const { weekStartsOn } = getPreferenceValues<Preferences>();
  return weekStart(dayOrToday(input.day), parseWeekStart(weekStartsOn));
}

/** Add a weekly objective. */
export default async function tool(input: Input) {
  const weekStartDay = targetWeek(input);
  await createObjective({
    title: input.title,
    weekStartDay,
    notes: input.notes,
    channel: input.channel,
  });
  return { title: input.title, weekStartDay };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Add “${input.title}” as a weekly objective?`,
  info: [
    { name: "Week of", value: targetWeek(input) },
    { name: "Notes", value: input.notes },
    { name: "Channel", value: input.channel },
  ],
});
