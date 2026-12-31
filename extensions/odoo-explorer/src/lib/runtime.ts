import { OdooClient } from "./client";
import { cacheForProfile } from "./raycast-cache";
import { getResolvedPreferences } from "./raycast-preferences";
import { Profile } from "./types";

export function createClientForProfile(profile: Profile): OdooClient {
  const prefs = getResolvedPreferences();
  return new OdooClient({
    profile,
    apiMode: prefs.apiMode,
    cache: cacheForProfile(profile.id),
    allowInsecureLoopback: prefs.allowInsecureLoopback,
  });
}
