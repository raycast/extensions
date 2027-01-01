import { getSelectedText } from "@raycast/api";
import { CaptureMenu, getCaptureSettings } from "./capture-menu";

async function selection() {
  const text = await getSelectedText();
  if (!text.trim()) throw new Error("No text is selected.");
  return { kind: "selection" as const, text, captured: new Date() };
}

export default function SelectionToMuse() {
  const settings = getCaptureSettings();
  if ("errorView" in settings) return settings.errorView;
  return <CaptureMenu settings={settings} read={selection} />;
}
