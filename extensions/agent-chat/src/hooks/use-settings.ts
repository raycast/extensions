import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { type Profile, DEFAULT_PROFILE_ID, parseOptions } from "../lib/model";
import {
  type Settings,
  credentialBinding,
  decodeSettings,
  EMPTY_SETTINGS,
  credentialBindingAction,
  validateProfile,
} from "../lib/settings";

const SETTINGS_KEY = "ai-settings-v1";

function preferences() {
  const pref = getPreferenceValues<Preferences>();
  const profile = validateProfile({
    id: DEFAULT_PROFILE_ID,
    name: "Default (Extension Preferences)",
    endpoint: pref.endpoint,
    model: pref.model,
    apiKey: pref.apiKey,
    systemPrompt: pref.systemPrompt,
    ...parseOptions(pref),
  });
  return { profile, language: pref.targetLanguage?.trim() || "English" };
}

async function readSettings(): Promise<Settings> {
  return decodeSettings(await LocalStorage.getItem<string>(SETTINGS_KEY));
}

async function writeSettings(settings: Settings): Promise<Settings> {
  const encoded = JSON.stringify(settings);
  // Validate on both sides of the storage boundary; never persist dangling templates.
  const validated = decodeSettings(encoded);
  await LocalStorage.setItem(SETTINGS_KEY, encoded);
  return validated;
}

async function loadSettings() {
  const defaults = preferences();
  let settings = await readSettings();
  const binding = credentialBinding(defaults.profile);
  if (credentialBindingAction(settings.defaultCredential, binding) === "save") {
    settings = await writeSettings({ ...settings, defaultCredential: binding });
  }
  return { defaults, settings };
}

// Reload the blocked profile without restarting the command or silently changing its destination.
export async function reloadBlockedProfile(
  previous: Profile,
): Promise<Profile> {
  const { defaults, settings } = await loadSettings();
  const profile =
    previous.id === DEFAULT_PROFILE_ID
      ? defaults.profile
      : settings.profiles.find((p) => p.id === previous.id);
  if (!profile || profile.endpoint !== previous.endpoint)
    throw new Error(
      "The model endpoint changed or was removed. Relaunch the command to use the new configuration.",
    );
  if (
    profile.id === DEFAULT_PROFILE_ID &&
    credentialBindingAction(
      settings.defaultCredential,
      credentialBinding(profile),
    ) === "confirm"
  )
    throw new Error(
      "Confirm the changed default endpoint in Manage AI Settings first.",
    );
  return profile;
}

export function useSettings() {
  // Do not persist a second copy of credentials in a cached data hook.
  const {
    data,
    isLoading: loading,
    error,
    mutate,
  } = usePromise(loadSettings, [], {
    onError: () => undefined,
  });
  const busy = useRef(false);
  const settings = data?.settings ?? EMPTY_SETTINGS;
  const defaults = data?.defaults;
  const credentialWarning = defaults
    ? credentialBindingAction(
        settings.defaultCredential,
        credentialBinding(defaults.profile),
      ) === "confirm"
    : false;

  async function update(change: (current: Settings) => Settings) {
    if (busy.current || !defaults) return false;
    busy.current = true;
    try {
      // Read latest before modifying, so separate commands do not use a stale snapshot.
      const next = await writeSettings(change(await readSettings()));
      await mutate(undefined, {
        optimisticUpdate: () => ({ defaults, settings: next }),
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
    if (!defaults) return false;
    const binding = credentialBinding(defaults.profile);
    return update((current) => ({ ...current, defaultCredential: binding }));
  }

  const profiles: Profile[] = defaults
    ? [defaults.profile, ...settings.profiles]
    : [];
  return {
    settings,
    profiles,
    language: defaults?.language ?? "English",
    loading,
    error: error?.message,
    credentialWarning,
    approveDefaultEndpoint,
    update,
  };
}

export type SettingsState = ReturnType<typeof useSettings>;
