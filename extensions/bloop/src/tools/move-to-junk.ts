import { Action, Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The ids of the emails, from search-emails or list-emails. */
  ids: string[];
  /** True to move them out of Junk back to the inbox instead: they aren't spam. */
  notSpam?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const count = `${input.ids.length} ${input.ids.length === 1 ? "email" : "emails"}`;
  return input.notSpam
    ? { message: `Move ${count} out of Junk to the inbox?` }
    : { style: Action.Style.Destructive, message: `Move ${count} to Junk?` };
};

/** Moves emails to Junk as spam, or back out of Junk to the inbox. */
export default async function tool(input: Input) {
  return input.notSpam ? bloop.notSpam(input.ids) : bloop.junk(input.ids);
}
