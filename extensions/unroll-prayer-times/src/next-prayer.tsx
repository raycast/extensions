import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { NAMES } from "./lib/brand";
import { errorText, loadPrayerData } from "./lib/data";
import { clock, countdown } from "./lib/format";
import { whereNow } from "./lib/schedule";

export default async function NextPrayer() {
  try {
    const now = new Date();
    const data = await loadPrayerData(now);
    const where = whereNow(data.days, now);
    const next = where.nextPrayer;
    if (!next) throw new Error("No times");
    const left = (at: Date) => countdown(at.getTime() - now.getTime());
    // In Fajr time the sunrise matters most: it is when Fajr's time ends.
    const fajrEnds =
      where.current?.name === "fajr" && where.next?.name === "sunrise" ? `Fajr ends in ${left(where.next.at)}. ` : "";
    await showHUD(`${fajrEnds}${NAMES[next.name]} in ${left(next.at)}, at ${clock(next.iso)}`);
  } catch (error) {
    const text = errorText(error instanceof Error ? error : undefined);
    await showFailureToast(error, { title: text.title, message: text.subtitle });
  }
}
