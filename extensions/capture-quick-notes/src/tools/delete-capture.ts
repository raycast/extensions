import { Tool } from "@raycast/api";
import { deleteCapture } from "../capture-cli";
import { captureConfirmation } from "../capture-confirmation";

type Input = {
  /** The id of the capture to delete, as returned by the get-captures tool. */
  id: string;
};

export default async function (input: Input) {
  return await deleteCapture(input.id);
}

export const confirmation: Tool.Confirmation<Input> = (input) =>
  captureConfirmation(
    input.id,
    "Move this capture to Recently Deleted for 30 days?",
  );
