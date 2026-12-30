import { runControlCommand } from "./command";

export default async function SaveActiveIkuna(): Promise<void> {
  await runControlCommand("save", {
    title: "Save active Ikuna?",
    message: "This overwrites the saved workspace for the active Ikuna with its current state.",
    primaryAction: "Save and Overwrite",
  });
}
