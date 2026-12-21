import { Clipboard, showHUD } from "@raycast/api";
import { getRomanDateOptions, t } from "./lib/preferences";
import { toRomanDate, today } from "./lib/roman-calendar";

export default async function Command() {
  const result = toRomanDate(today(), getRomanDateOptions());
  const text = `${result.abbreviated} ${result.yearAbbreviated}`;
  await Clipboard.copy(text);
  await showHUD(`${t("Copied", "Copié")} · ${text}`);
}
