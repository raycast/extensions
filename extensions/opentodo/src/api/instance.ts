import { getPreferenceValues, open } from "@raycast/api";
import { OpenTodoClient } from "./client";

export interface ExtensionPreferences {
  serverUrl: string;
  apiToken: string;
  defaultWorkspace?: string;
  enableConfetti?: boolean;
  showUrgencyScores?: boolean;
}

export function getExtensionPreferences(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

let cachedClient: OpenTodoClient | null = null;
let cachedKey = "";

export function getOpenTodoClient(): OpenTodoClient {
  const prefs = getExtensionPreferences();
  const key = `${prefs.serverUrl}::${prefs.apiToken}`;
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
