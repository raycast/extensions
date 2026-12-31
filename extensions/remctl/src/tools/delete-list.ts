import type { Tool } from "@raycast/api";
import { listTarget } from "../lib/argv";
import { cachedSnapshot } from "../lib/store";
import { confirmDestructive, findList, write } from "../lib/tools";

type Input = {
  /** The list's name. Use this or listId. Only delete a list the user explicitly asked to delete. */
  list?: string;
  listId?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const found = findList(cachedSnapshot()?.lists ?? [], input);
  return confirmDestructive(
    `Delete the list “${found?.title ?? input.list ?? input.listId}” and every reminder in it?`,
    [{ name: "Reminders", value: found?.count !== undefined ? String(found.count) : undefined }],
  );
};

/** Delete a list and all of its reminders. */
export default async function tool(input: Input) {
  return write(listTarget("list-delete", input, ["--force"]));
}
