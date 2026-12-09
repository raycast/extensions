import {
  getPreferenceValues,
  LocalStorage,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChatConfig,
  type ParameterFields,
  type Profile,
  DEFAULT_PROFILE_ID,
  parseOptions,
} from "../lib/model";
import {
  type Settings,
  credentialBinding,
  decodeSettings,
  EMPTY_SETTINGS,
  credentialBindingAction,
  validateProfile,
} from "../lib/settings";

const SETTINGS_KEY = "ai-settings-v1";
type Preferences = Pick<
  ChatConfig,
  "endpoint" | "model" | "apiKey" | "systemPrompt"
> &
  ParameterFields & { targetLanguage?: string };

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

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS);
  const [defaults, setDefaults] = useState<ReturnType<typeof preferences>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [credentialWarning, setCredentialWarning] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const pref = preferences();
        let stored = await readSettings();
        const binding = credentialBinding(pref.profile);
        const bindingAction = credentialBindingAction(
          stored.defaultCredential,
          binding,
        );
        if (bindingAction === "save") {
          stored = await writeSettings({
            ...stored,
            defaultCredential: binding,
          });
        }
        if (alive) {
          setDefaults(pref);
          setSettings(stored);
          setCredentialWarning(bindingAction === "confirm");
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback(
    async (change: (current: Settings) => Settings) => {
      if (busy.current) return false;
      busy.current = true;
      try {
        // Read latest before modifying, so separate commands do not use a stale snapshot.
        const next = await writeSettings(change(await readSettings()));
        setSettings(next);
        return true;
      } catch (e) {
        await showToast(
          Toast.Style.Failure,
          "Could not save AI settings",
          e instanceof Error ? e.message : String(e),
        );
        return false;
      } finally {
        busy.current = false;
      }
    },
    [],
  );

  async function approveDefaultEndpoint() {
    if (!defaults) return false;
    const binding = credentialBinding(defaults.profile);
    if (
      await update((current) => ({ ...current, defaultCredential: binding }))
    ) {
      setCredentialWarning(false);
      return true;
    }
    return false;
  }

  const profiles: Profile[] = defaults
    ? [defaults.profile, ...settings.profiles]
    : [];
  return {
    settings,
    profiles,
    language: defaults?.language ?? "English",
    loading,
    error,
    credentialWarning,
    approveDefaultEndpoint,
    update,
  };
}

export type SettingsState = ReturnType<typeof useSettings>;
