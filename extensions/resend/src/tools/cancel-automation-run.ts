import { Action, Tool } from "@raycast/api";
import { getResend, withResend } from "../lib/oauth";
import { unwrapResponse } from "./utils";

type Input = {
  /** The automation ID. Get it from list-automations. */
  automationId: string;
  /** The ID of a running automation run. Get it from list-automation-runs. */
  runId: string;
  /** The automation name, shown only in the confirmation dialog. */
  automationName?: string;
};

const tool = async (input: Input) => {
  const response = await getResend().automations.runs.cancel({
    automationId: input.automationId,
    runId: input.runId,
  });
  return unwrapResponse(response, "cancel automation run");
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  title: "Cancel Automation Run",
  message: "Stop this run before its remaining steps execute? This cannot be undone.",
  info: [
    ...(input.automationName ? [{ name: "Automation", value: input.automationName }] : []),
    { name: "Run ID", value: input.runId },
  ],
});

export default withResend(tool);
