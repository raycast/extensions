import { findZone, type SavedZone, type Zone } from "./view.ts";
import { isSilent } from "./volume.ts";

export type ZoneChoice = { value: string; title: string; zone?: Zone; isMissing?: boolean };

const AUTOMATIC = "automatic";
const named = (zone: Zone) => `${zone.display_name}${isSilent(zone) ? " · Muted" : ""}`;

// What to choose from, the selected one first. Raycast selects the first one on its own, and reports that like a choice of
// the user, whenever it does not find the selected one, as when the zones arrive. In this order that changes nothing.
export function zoneChoices(zones: Zone[], zone?: Zone, chosen?: SavedZone): ZoneChoice[] {
  const chosenZone = findZone(zones, chosen);
  const choices = zones.map((item) => ({
    // Grouping gives a zone another id, so the chosen one is known by the output that was saved.
    value: (item === chosenZone && chosen?.output) || item.outputs?.[0]?.output_id || item.zone_id,
    title: named(item),
    zone: item,
  }));
  const automatic = { value: AUTOMATIC, title: "Automatic" };
  if (!chosen) return [{ ...automatic, title: zone ? `Automatic · ${named(zone)}` : automatic.title }, ...choices];
  const selected = choices.find((item) => item.zone === chosenZone) ?? {
    value: chosen.output ?? chosen.name,
    title: `${chosen.name} · Not Found`,
    isMissing: true,
  };
  return [selected, automatic, ...choices.filter((item) => item !== selected)];
}
