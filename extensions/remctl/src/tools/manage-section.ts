import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmDestructive, confirmWrite, write } from "../lib/tools";

type Input = {
  action: "create" | "rename" | "delete";
  /** The section's name (its current name for rename and delete). */
  section: string;
  /** For rename: the new name. */
  newName?: string;
  /** The list that holds the section (name). Use this, listId, or smartList. */
  list?: string;
  listId?: number;
  /** A custom smart list's name, for its own sections (create only). */
  smartList?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  input.action === "delete"
    ? confirmDestructive(`Delete the section “${input.section}”?`, [
        { name: "Note", value: "Its reminders stay in the list, outside any section" },
      ])
    : confirmWrite(`${input.action === "create" ? "Create" : "Rename"} the section “${input.section}”?`, [
        { name: "New name", value: input.newName },
      ]);

/** Create, rename, or delete a section in a list (or create one in a custom smart list). */
export default async function tool(input: Input) {
  const target = input.smartList
    ? opt("--smart-list", input.smartList)
    : input.listId !== undefined
      ? ["--list-id", String(input.listId)]
      : opt("--list", input.list);
  if (!target.length) return { error: "Name the list (list or listId) or smartList." };
  const options =
    input.action === "rename" ? opt("--new-name", input.newName) : input.action === "delete" ? ["--force"] : [];
  if (input.action === "rename" && !input.newName) return { error: "rename needs newName." };
  return write([`section-${input.action}`, ...target, ...options, "--private", "--json", "--", input.section]);
}
