import { Tool } from "@raycast/api";
import { ardia } from "../lib";

type Input = {
  /** Tab ids from list-tabs */
  tabs: string[];
  /** Group id or name from list-groups; omit to take the tabs out of every group */
  group?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: input.group
    ? `Move ${input.tabs.length} tab(s) into "${input.group}"?`
    : `Take ${input.tabs.length} tab(s) out of their groups?`,
});

/** Move tabs into a tab group, or to the top level. */
export default async function tool(input: Input) {
  return ardia(["tabs", "move", ...input.tabs, ...(input.group ? ["--group", input.group] : ["--top"]), "--json"]);
}
