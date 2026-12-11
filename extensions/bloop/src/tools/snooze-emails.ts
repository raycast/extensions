import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";
import { parseTime, when } from "../lib/ai";

type Input = {
  /** The ids of the emails to snooze. */
  ids: string[];
  /** When they come back to the inbox: a date and time in ISO 8601, at least a minute from now. */
  until: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Snooze ${input.ids.length} ${input.ids.length === 1 ? "email" : "emails"}?`,
  info: [{ name: "Until", value: when(input.until) }],
});

/** Snoozes emails out of the inbox until a time, when they come back as unread. */
export default async function tool(input: Input) {
  return bloop.snooze(parseTime(input.until), input.ids);
}
