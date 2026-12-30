import { Tool } from "@raycast/api";
import { restoreCapture } from "../capture-cli";
import { captureConfirmation } from "../capture-confirmation";

type Input = {
  /** The id of the capture, as returned by the get-captures tool. */
  id: string;
};

export default async function (input: Input) {
  return await restoreCapture(input.id);
}

export const confirmation: Tool.Confirmation<Input> = (input) =>
  captureConfirmation(input.id, "Restore this capture from Recently Deleted?");
