import { getSelectedText } from "@raycast/api";
import { CaptureMenu } from "./capture-menu";

async function selection() {
  const text = await getSelectedText();
  if (!text.trim()) throw new Error("No text is selected.");
  return { kind: "selection" as const, text, captured: new Date() };
}

export default function SelectionToDot() {
  return <CaptureMenu read={selection} />;
}
