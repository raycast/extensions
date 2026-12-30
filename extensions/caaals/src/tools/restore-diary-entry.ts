import { Tool } from "@raycast/api";
import { restoreDiaryEntry } from "../api";
import { entryView } from "../assistant";

type Input = {
  /** The id of an entry that was deleted. */
  entryId: string;
  /** The food's name, shown to the user when they are asked to confirm. */
  foodName?: string;
};

/**
 * Brings back an entry that was deleted from the user's Caaals diary, as it
 * was. Returns the entry.
 */
export default async function restoreDiaryEntryTool(input: Input) {
  return { restored: entryView(await restoreDiaryEntry(input.entryId)) };
}

// A restore is a write like the others: it puts food back on a day's count, so the user is asked first.
export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Bring this back to your Caaals diary?",
  info: [{ name: "Entry", value: input.foodName?.trim() || input.entryId }],
});
