import { getPreferenceValues } from "@raycast/api";
import { EcoFlowClient } from "./client";

export function createEcoFlowClient(signal?: AbortSignal): EcoFlowClient {
  const preferences = getPreferenceValues<Preferences>();
  return new EcoFlowClient(
    {
      accessKey: preferences.accessKey,
      secretKey: preferences.secretKey,
    },
    signal ? { signal } : {},
  );
}
