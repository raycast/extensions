import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmWrite, write } from "../lib/tools";

type Input = {
  /** restoreId from get-recently-deleted. */
  restoreId: number;
  /** Destination list name. One of list or listId is required: deletion clears the original list. */
  list?: string;
  listId?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite("Restore this reminder?", [{ name: "Into", value: input.list ?? String(input.listId ?? "") }]);

/** Recover a deleted reminder and its subtasks into a list, keeping their ids. */
export default async function tool(input: Input) {
  if (input.listId === undefined && !input.list) return { error: "Name the destination list (list or listId)." };
  const target = input.listId !== undefined ? ["--list-id", String(input.listId)] : opt("--list", input.list);
  return write(["restore", String(input.restoreId), ...target, "--private"]);
}
