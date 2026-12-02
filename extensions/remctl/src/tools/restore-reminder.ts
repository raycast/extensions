import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmWrite, read, write } from "../lib/tools";

type Input = {
  /** restoreId from get-recently-deleted. */
  restoreId: number;
  /** Destination list name. One of list or listId is required: deletion clears the original list. */
  list?: string;
  listId?: number;
};

type Deleted = { items?: { restoreId: number; title: string; subtasks?: unknown[] }[] };

/** Name the reminder being restored: look its restoreId up in Recently Deleted. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const found = await read(["deleted", "--limit", "500"])
    .then((page) => (page as Deleted).items?.find((item) => item.restoreId === input.restoreId))
    .catch(() => undefined);
  return confirmWrite(found ? `Restore “${found.title}”?` : `Restore deleted reminder #${input.restoreId}?`, [
    { name: "Into", value: input.list ?? String(input.listId ?? "") },
    { name: "Subtasks", value: found?.subtasks?.length ? String(found.subtasks.length) : undefined },
  ]);
};

/** Recover a deleted reminder and its subtasks into a list, keeping their ids. */
export default async function tool(input: Input) {
  if (input.listId === undefined && !input.list) return { error: "Name the destination list (list or listId)." };
  const target = input.listId !== undefined ? ["--list-id", String(input.listId)] : opt("--list", input.list);
  return write(["restore", String(input.restoreId), ...target, "--private"]);
}
