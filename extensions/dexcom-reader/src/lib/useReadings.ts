import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { MINUTE_MS, fetchHistory } from "./readings";

// The last `minutes` of readings for the account in settings, for a widget.
// Raycast refreshes a hidden widget at its manifest interval but keeps a visible one running, so this refreshes
// every minute while the card is shown. fetchHistory only asks Dexcom once a new reading is due, so between
// readings this just updates the reading's age.
export function useReadings(minutes: number, mmol: boolean) {
  const { accountName, isNorthAmerica } = getPreferenceValues<Preferences>();
  const result = useCachedPromise(fetchHistory, [
    accountName,
    isNorthAmerica,
    minutes,
    mmol,
  ]);
  const { revalidate } = result;

  useEffect(() => {
    const timer = setInterval(revalidate, MINUTE_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return result;
}
