import { Action, Tool } from "@raycast/api";
import { ardia } from "../lib";

type Input = {
  /** list, get, set, append or rm */
  action: "list" | "get" | "set" | "append" | "rm";
  /** Site as host[:port], e.g. app.slack.com. Not needed for list */
  site?: string;
  /** Text for set or append */
  text?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.action === "list" || input.action === "get") return undefined;
  return {
    style: input.action === "set" || input.action === "rm" ? Action.Style.Destructive : Action.Style.Regular,
    message: `${input.action} notes for ${input.site}?`,
    info: [{ name: "Text", value: input.text ?? "" }],
  };
};

/** Read or write Ardia's plain-text notes per site. */
export default async function tool(input: Input) {
  const a = ["notes", input.action];
  if (input.site) a.push(input.site);
  if (input.text !== undefined && (input.action === "set" || input.action === "append")) a.push(input.text);
  return ardia(a);
}
