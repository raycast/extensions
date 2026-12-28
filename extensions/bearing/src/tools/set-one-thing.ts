import { Tool } from "@raycast/api";
import { call } from "../bearing";

type Input = {
  /** The one most important thing for today, in a few words. */
  title: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Set today's one thing in Bearing?",
  info: [{ name: "One thing", value: input.title }],
});

/** Sets today's one thing and holds time for it on the calendar. */
export default (input: Input) => call("set_one_thing", { title: input.title });
