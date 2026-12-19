import { Tool } from "@raycast/api";
import { getResend, withResend } from "../lib/oauth";
import { unwrapResponse } from "./utils";

type Input = {
  /** The email address Resend should stop sending to. */
  email: string;
};

const tool = async (input: Input) => {
  const response = await getResend().suppressions.add({ email: input.email.trim() });
  return unwrapResponse(response, "add suppression");
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  title: "Suppress Address",
  message: "Resend will stop delivering every email to this address until the suppression is removed.",
  info: [{ name: "Email", value: input.email }],
});

export default withResend(tool);
