import { LocalStorage } from "@raycast/api";
import { Location } from "../models/location.js";
import { parseLocationRecords } from "./location-records.js";

export const LOCATIONS_STORAGE_KEY = "locations:v1";

export async function loadLocations(): Promise<Location[] | undefined> {
  const stored = await LocalStorage.getItem<string>(LOCATIONS_STORAGE_KEY);
  if (stored === undefined) return undefined;
  if (typeof stored !== "string") {
    throw new Error("Stored location data is not text. It was left unchanged.");
  }

  return parseLocationRecords(stored, "Stored location data");
}

export async function saveLocations(locations: Location[]): Promise<void> {
  await LocalStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(locations));
}
