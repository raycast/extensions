import { getPreferenceValues, open } from "@raycast/api";
import { connectionScope, OpenTodoClient } from "./client";

export function getExtensionPreferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

let cachedClient: OpenTodoClient | null = null;
let cachedKey = "";

export function getOpenTodoClient(expectedScope?: string): OpenTodoClient {
  const prefs = getExtensionPreferences();
  const key = connectionScope(prefs);
  if (expectedScope && expectedScope !== key) {
    throw new Error("OpenTodo connection changed. Refresh to reload.");
  }
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new OpenTodoClient({
      serverUrl: prefs.serverUrl,
      apiToken: prefs.apiToken,
    });
    cachedKey = key;
  }
  return cachedClient;
}

export async function celebrateIfEnabled(): Promise<void> {
  const prefs = getExtensionPreferences();
  if (prefs.enableConfetti) {
    try {
      await open("raycast://confetti");
    } catch {
      // Ignore if confetti deep link is unavailable
    }
  }
}
