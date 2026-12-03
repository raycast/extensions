import { Tool } from "@raycast/api";
import { getResend, withResend } from "../lib/oauth";
import { unwrapResponse } from "./utils";

type Input = {
  /** The suppression ID or suppressed email address. Get it from list-suppressions. */
  suppression: string;
};

const tool = async (input: Input) => {
  const response = await getResend().suppressions.remove(input.suppression.trim());
  return unwrapResponse(response, "remove suppression");
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  title: "Remove Suppression",
  message:
    "Resend will deliver email to this address again. Addresses suppressed after a bounce or complaint may hurt your sender reputation.",
  info: [{ name: "Suppression", value: input.suppression }],
});

export default withResend(tool);
