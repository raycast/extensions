import { Action, Tool } from "@raycast/api";
import { ardia } from "../lib";

type Input = {
  /** Tab ids from list-tabs */
  ids: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  message: `Close ${input.ids.length} tab(s)?`,
  info: [{ name: "Tab ids", value: input.ids.join(", ") }],
});

/** Close tabs by id. Pinned tabs unload instead of closing. */
export default async function tool(input: Input) {
  return ardia(["tabs", "close", ...input.ids]);
}
