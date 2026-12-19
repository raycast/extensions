import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmDestructive, confirmWrite, write } from "../lib/tools";

type Input = {
  action: "create" | "rename" | "add-lists" | "remove-lists" | "delete";
  /** The group's name (its current name for changes). */
  group: string;
  /** For rename: the new name. */
  newName?: string;
  /** For create, add-lists, and remove-lists: list names to move in or out. Reminders stay in their lists. */
  lists?: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  input.action === "delete"
    ? confirmDestructive(`Delete the group “${input.group}”?`, [
        { name: "Note", value: "Its lists move to the top level; no reminders are deleted" },
      ])
    : confirmWrite(`Change the group “${input.group}”?`, [
        { name: "Action", value: input.action },
        { name: "New name", value: input.newName },
        { name: "Lists", value: input.lists?.join(", ") },
      ]);

/** Create, rename, or delete a list group, or move lists in and out of it. Groups hold lists, not reminders. */
export default async function tool(input: Input) {
  const lists = input.lists ?? [];
  switch (input.action) {
    case "create":
      return write([
        "group-create",
        ...lists.flatMap((list) => opt("--add-list", list)),
        "--private",
        "--json",
        "--",
        input.group,
      ]);
    case "rename":
      if (!input.newName) return { error: "rename needs newName." };
      return write(["group-edit", ...opt("--new-name", input.newName), "--private", "--json", "--", input.group]);
    case "add-lists":
      return write([
        "group-edit",
        ...lists.flatMap((list) => opt("--add-list", list)),
        "--private",
        "--json",
        "--",
        input.group,
      ]);
    case "remove-lists":
      return write([
        "group-edit",
        ...lists.flatMap((list) => opt("--remove-list", list)),
        "--private",
        "--json",
        "--",
        input.group,
      ]);
    case "delete":
      return write(["group-delete", "--private", "--force", "--json", "--", input.group]);
  }
}
