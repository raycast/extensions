import { Clipboard, showHUD } from "@raycast/api";
import { getRomanDateOptions } from "./lib/preferences";
import { toRomanDate, today } from "./lib/roman-calendar";

export default async function Command() {
  const result = toRomanDate(today(), getRomanDateOptions());
  const text = `${result.abbreviated} ${result.yearAbbreviated}`;
  try {
    await Clipboard.copy(text);
  } catch {
    await showHUD("Could not copy the Roman date");
    return;
  }
  await showHUD(`Copied · ${text}`);
}
