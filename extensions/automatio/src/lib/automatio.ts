import { getPreferenceValues } from "@raycast/api";
import { type Client, createClient } from "./client";

export function getClient(): Client {
  return createClient({ apiKey: getPreferenceValues<Preferences>().apiKey });
}
