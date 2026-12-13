// Which color marks a gain, from the Price Colors preference. Shared by Search Quotes and the widget.
import { Color, getPreferenceValues } from "@raycast/api";
import type { Instrument } from "./symbols";

// Most of Asia shows gains in red; crypto exchanges show them in green everywhere.
export function redForGains(instrument: Pick<Instrument, "kind">): boolean {
  const { priceColors } = getPreferenceValues<ExtensionPreferences>();
  if (priceColors === "red-up") return true;
  if (priceColors === "red-up-stocks") return instrument.kind !== "crypto";
  return false;
}

export function changeColor(value: number | null | undefined, instrument: Pick<Instrument, "kind">): Color {
  if (value === null || value === undefined) return Color.SecondaryText;
  const gain = value >= 0;
  return gain !== redForGains(instrument) ? Color.Green : Color.Red;
}
