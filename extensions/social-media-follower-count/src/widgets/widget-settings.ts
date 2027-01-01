import { getPreferenceValues } from "@raycast/api";
import { useState } from "react";
import { ProfileInputs, readProfiles } from "../accounts";
import { platforms, providers } from "../platforms";

export function useSettingsForWidgetRun<WidgetPreferences extends Preferences>() {
  const [settings] = useState(() => {
    const preferences = getPreferenceValues<WidgetPreferences>();
    const inputs: ProfileInputs = {};
    for (const platform of platforms) {
      inputs[platform] = preferences[providers[platform].preference];
    }

    return {
      preferences,
      profiles: readProfiles(inputs),
      credentials: {
        youtubeApiKey: preferences.youtubeApiKey,
      },
    };
  });

  return settings;
}
