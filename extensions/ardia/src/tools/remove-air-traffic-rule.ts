import { Action, Tool } from "@raycast/api";
import { call } from "../lib";

type Input = {
  /** Rule id from list-air-traffic-rules */
  id: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  message: "Remove this Air Traffic rule?",
  info: [{ name: "Rule id", value: input.id }],
});

/** Remove an Air Traffic Control rule. */
export default async function tool(input: Input) {
  return call("airTraffic.removeRule", { id: input.id });
}
