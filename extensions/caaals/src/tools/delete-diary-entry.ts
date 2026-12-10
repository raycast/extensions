import { Action, Tool } from "@raycast/api";
import { deleteDiaryEntry } from "../api";

type Input = {
  /** The entry's id, from the diary or from what a log returned. */
  entryId: string;
  /** The food's name, shown to the user when they are asked to confirm. */
  foodName?: string;
};

/**
 * Deletes one entry from the user's Caaals diary. A deleted entry can be
 * brought back with its id.
 */
export default async function deleteDiaryEntryTool(input: Input) {
  await deleteDiaryEntry(input.entryId);
  return { deleted: input.entryId, note: "It can be brought back. Tell the user it can be undone." };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  message: "Delete this from your Caaals diary? You can bring it back.",
  info: [{ name: "Entry", value: input.foodName?.trim() || input.entryId }],
});
