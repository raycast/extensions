import type { Tool } from "@raycast/api";
import { listTarget, opt } from "../lib/argv";
import { confirmWrite, findList, freshSnapshot, write } from "../lib/tools";

type Input = {
  /** The list's current name. Use this or listId. */
  list?: string;
  listId?: number;
  newName?: string;
  /** red, orange, yellow, green, blue, purple, brown, gray, cyan, teal, or "#RRGGBB". */
  color?: string;
  emoji?: string;
  /** An official Reminders symbol name, such as "education3". */
  symbol?: string;
  /** true turns it into a Groceries list; false back into a standard list. */
  groceries?: boolean;
  /** Pin or unpin it in Reminders' sidebar. */
  pinned?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite(`Update the list “${input.list ?? input.listId}”?`, [
    { name: "New name", value: input.newName },
    { name: "Color", value: input.color },
    { name: "Icon", value: input.emoji ?? input.symbol },
    { name: "Groceries", value: input.groceries === undefined ? undefined : String(input.groceries) },
    { name: "Pinned", value: input.pinned === undefined ? undefined : String(input.pinned) },
  ]);

/** Rename a list, change its appearance or Groceries mode, or pin it. */
export default async function tool(input: Input) {
  // A rename changes the name the pin step would look for, so address the list by id first.
  let target: { list?: string; listId?: number } = input;
  if (input.newName && input.pinned !== undefined && input.listId === undefined) {
    const found = findList((await freshSnapshot()).lists, input);
    if (!found) return { error: `No list named “${input.list}”. Call get-lists for names.` };
    target = { listId: found.id };
  }
  const results: unknown[] = [];
  const appearance = [
    ...opt("--new-name", input.newName),
    ...opt("--color", input.color),
    ...opt("--emoji", input.emoji),
    ...opt("--symbol", input.symbol),
    ...(input.groceries === true ? ["--groceries"] : input.groceries === false ? ["--standard"] : []),
  ];
  if (appearance.length) results.push(await write(listTarget("list-edit", target, [...appearance, "--private"])));
  if (input.pinned !== undefined)
    results.push(await write(listTarget(input.pinned ? "list-pin" : "list-unpin", target, ["--private"])));
  if (!results.length) return { error: "Nothing to change." };
  return results.length === 1 ? results[0] : { results };
}
