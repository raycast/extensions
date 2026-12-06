import { AI, Alert, confirmAlert, environment, getPreferenceValues, LocalStorage } from "@raycast/api";
import { type AiSettings, type Completer, completerFor, type ProviderId } from "./providers";

interface Raw {
  aiProvider?: string;
  aiSendContents?: boolean;
  ollamaModel?: string;
  aiBaseUrl?: string;
  aiModel?: string;
  aiApiKey?: string;
}

const PROVIDERS: ProviderId[] = ["rules", "raycast", "ollama", "openai"];

export function getAiSettings(): AiSettings {
  const raw = getPreferenceValues<Raw>();
  return {
    provider: PROVIDERS.includes(raw.aiProvider as ProviderId) ? (raw.aiProvider as ProviderId) : "rules",
    sendContents: raw.aiSendContents === true,
    ollamaModel: raw.ollamaModel?.trim() || "llama3.2",
    ollamaUrl: "http://127.0.0.1:11434",
    baseUrl: raw.aiBaseUrl?.trim() || "https://api.openai.com/v1",
    model: raw.aiModel?.trim() || "gpt-4o-mini",
    apiKey: raw.aiApiKey?.trim() || undefined,
  };
}

function raycastAvailable(): boolean {
  try {
    return environment.canAccess(AI);
  } catch {
    return false;
  }
}

/** The configured model, or undefined for built-in rules. */
export function getCompleter(): Completer | undefined {
  return completerFor(getAiSettings(), {
    raycastAsk: (prompt, options) => AI.ask(prompt, options),
    raycastAvailable: raycastAvailable(),
  });
}

/**
 * Before the first request that leaves this Mac, says exactly what will be sent and asks. The answer is
 * remembered per provider and per kind of data (names only, or names and contents).
 */
export async function ensureConsent(completer: Completer | undefined, sendsContents: boolean): Promise<boolean> {
  if (!completer?.remote) return true;
  const key = `ai-consent-${completer.id}-${sendsContents ? "contents" : "names"}`;
  if ((await LocalStorage.getItem<string>(key)) === "yes") return true;
  const ok = await confirmAlert({
    title: `Send to ${completer.label}?`,
    message: sendsContents
      ? "File names and the beginning of their contents (text, PDF text, or text found in images) will be sent to this online service to make suggestions. Nothing changes until you confirm the preview."
      : "Only file names, sizes and dates will be sent to this online service, not file contents. Nothing changes until you confirm the preview.",
    primaryAction: { title: "Allow", style: Alert.ActionStyle.Default },
  });
  if (ok) await LocalStorage.setItem(key, "yes");
  return ok;
}
