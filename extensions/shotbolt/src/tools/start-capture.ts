import { Tool } from "@raycast/api";
import { captureRequest } from "../capture-options";
import { openShotboltLink } from "../shotbolt";

type Input = {
  /** What to capture. Use area for a region the user will select. */
  mode: "area" | "window" | "fullscreen" | "previous-area";
  /** One action after capture. Omit this to use Shotbolt’s usual behavior. */
  action?: "copy" | "save" | "annotate" | "pin";
};

export const confirmation: Tool.Confirmation<Input> = async ({
  mode,
  action,
}) => ({
  message: `Start a Shotbolt ${mode.replace("-", " ")} capture${action ? ` and ${action} it` : " using its default settings"}?`,
});

export default async function startCapture({ mode, action }: Input) {
  await openShotboltLink(...captureRequest(mode, action));
  return "Sent the capture request to Shotbolt. Finish any selection in Shotbolt.";
}
