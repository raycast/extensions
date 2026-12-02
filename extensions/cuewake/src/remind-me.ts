import { LaunchProps } from "@raycast/api";
import { sendToCuewake } from "./link";

/** The same choices as the notch's Do Later menu. Cuewake reads the sentence like a typed reminder. */
export function reminderText(text: string, when: string): string {
  return `Remind me ${when} to ${text.trim().replace(/^to\s+/i, "")}`;
}

export default async function Command(props: LaunchProps<{ arguments: { text: string; when: string } }>) {
  await sendToCuewake("leave", reminderText(props.arguments.text, props.arguments.when || "in 1 hour"));
}
