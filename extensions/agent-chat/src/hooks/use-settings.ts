import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { type Profile, PREFERENCES_PROFILE_ID } from "../lib/model";
import {
  type Settings,
  credentialBinding,
  decodeSettings,
  EMPTY_SETTINGS,
  resolvePreferences,
} from "../lib/settings";

const SETTINGS_KEY = "ai-settings-v1";

async function readSettings(): Promise<Settings> {
  return decodeSettings(await LocalStorage.getItem<string>(SETTINGS_KEY));
}

async function loadSettings(change?: (current: Settings) => Settings) {
  const current = await readSettings();
  const preferences = getPreferenceValues<Preferences>();
  const resolved = resolvePreferences(
    change ? change(current) : current,
    preferences,
  );
  if (change || resolved.settings !== current) {
    const encoded = JSON.stringify(resolved.settings);
    decodeSettings(encoded);
    await LocalStorage.setItem(SETTINGS_KEY, encoded);
  }
  return {
    ...resolved,
    language: preferences.targetLanguage?.trim() || "English",
  };
}

// Reload the blocked profile without restarting the command or silently changing its destination.
export async function reloadBlockedProfile(
  previous: Profile,
): Promise<Profile> {
  const state = await loadSettings();
  const fromPreferences = previous.id === PREFERENCES_PROFILE_ID;
  if (fromPreferences && state.credentialWarning)
    throw new Error(
      "Confirm the changed endpoint in Manage AI Settings first.",
    );
  if (fromPreferences && state.preferenceError)
    throw new Error(state.preferenceError);
  const profile = state.profiles.find((p) => p.id === previous.id);
  if (!profile || profile.endpoint !== previous.endpoint)
    throw new Error(
      "The model endpoint changed or was removed. Relaunch the command to use the new configuration.",
    );
  return profile;
}

export function useSettings() {
  // Keep credentials out of persistent hook caches.
  const {
    data,
    isLoading: loading,
    error,
    mutate,
    revalidate,
  } = usePromise(loadSettings, [], {
    onError: () => undefined,
  });
  const busy = useRef(false);
  const settings = data?.settings ?? EMPTY_SETTINGS;

  async function update(change: (current: Settings) => Settings) {
    if (busy.current || !data) return false;
    busy.current = true;
    try {
      const next = await loadSettings(change);
      await mutate(undefined, {
        optimisticUpdate: () => next,
        rollbackOnError: false,
        shouldRevalidateAfter: false,
      });
      return true;
    } catch (e) {
      await showFailureToast(e, { title: "Could not save AI settings" });
      return false;
    } finally {
      busy.current = false;
    }
  }

  async function approveDefaultEndpoint() {
    if (!data?.preferenceProfile) return false;
    const binding = credentialBinding(data.preferenceProfile);
    return update((current) => ({ ...current, defaultCredential: binding }));
  }

  return {
    settings,
    profiles: data?.profiles ?? [],
    language: data?.language ?? "English",
    loading,
    error: error?.message,
    preferenceError: data?.preferenceError,
    credentialWarning: data?.credentialWarning,
    approveDefaultEndpoint,
    reload: revalidate,
    update,
  };
}

export type SettingsState = ReturnType<typeof useSettings>;
