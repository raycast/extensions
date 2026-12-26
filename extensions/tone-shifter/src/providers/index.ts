import { createOllamaProvider } from "./ollama";
import { createOpenAICompatibleProvider } from "./openaiCompatible";
import { ExtensionPreferences, LLMProvider, ProviderSettingsError } from "./types";

export function createProvider(preferences: ExtensionPreferences): LLMProvider {
  switch (preferences.provider) {
    case "apple-fm":
      if (process.platform === "darwin") {
        return {
          async rewrite(request) {
            const { createAppleFoundationProvider } = await import("./appleFoundation");
            return createAppleFoundationProvider(preferences).rewrite(request);
          },
        };
      }
      throw new ProviderSettingsError("Choose Ollama or OpenAI-compatible in Provider Settings on Windows.");
    case "ollama":
      return createOllamaProvider(preferences);
    case "openai-compatible":
      return createOpenAICompatibleProvider(preferences);
    default:
      throw new Error(`Unsupported provider "${String(preferences.provider)}". Choose a provider in the extension preferences.`);
  }
}
