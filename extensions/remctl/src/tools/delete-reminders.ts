import type { Tool } from "@raycast/api";
import { confirmDestructive, titlesFor, write } from "../lib/tools";

type Input = {
  /** Numeric reminder ids (up to 50). Only delete what the user asked to delete. */
  reminderIds: number[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmDestructive(
    input.reminderIds.length === 1
      ? `Delete “${titlesFor(input.reminderIds)[0]}”?`
      : `Delete ${input.reminderIds.length} reminders?`,
    [
      { name: "Reminders", value: titlesFor(input.reminderIds).join("\n") },
      { name: "Recovery", value: "Recently Deleted keeps them for up to 30 days" },
    ],
  );

/** Delete reminders and their subtasks. They can be restored from Recently Deleted for up to 30 days. */
export default async function tool(input: Input) {
  const ids = input.reminderIds.map(String);
  return write(["delete", ...ids, ...(ids.length > 1 ? ["--batch"] : []), "--force"]);
}
