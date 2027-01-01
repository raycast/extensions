import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmWrite, write } from "../lib/tools";

type Input = {
  name: string;
  /** red, orange, yellow, green, blue, purple, brown, gray, cyan, teal, or "#RRGGBB". */
  color?: string;
  /** One emoji as the list icon. */
  emoji?: string;
  /** An official Reminders symbol name, such as "education3" (see RemCTL's list-symbols). */
  symbol?: string;
  /** Make it a Groceries list that sorts items into aisles. */
  groceries?: boolean;
  /** Put it in this list group (name). */
  group?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite(`Create the list “${input.name}”?`, [
    { name: "Color", value: input.color },
    { name: "Icon", value: input.emoji ?? input.symbol },
    { name: "Group", value: input.group },
  ]);

/** Create a Reminders list. Returns its numeric id. */
export default async function tool(input: Input) {
  const needsPrivate = !!(
    input.emoji ||
    input.symbol ||
    input.groceries ||
    input.group ||
    input.color?.startsWith("#")
  );
  return write([
    "list-create",
    ...opt("--color", input.color),
    ...(needsPrivate ? ["--private"] : []),
    ...opt("--emoji", input.emoji),
    ...opt("--symbol", input.symbol),
    ...(input.groceries ? ["--groceries"] : []),
    ...opt("--group", input.group),
    "--json",
    "--",
    input.name,
  ]);
}
