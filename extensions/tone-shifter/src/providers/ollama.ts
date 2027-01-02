import { ExtensionPreferences, LLMProvider, RewriteRequest, requireNonEmptyOutput, systemInstruction, timeoutMilliseconds, validateRequest } from "./types";
import { normalizeBaseUrl, postJson } from "./http";

export function createOllamaProvider(preferences: ExtensionPreferences): LLMProvider {
  const baseUrl = normalizeBaseUrl(preferences.ollamaBaseUrl || "http://localhost:11434", "Ollama");
  const model = preferences.ollamaModel?.trim();
  if (!model) {
    throw new Error("Set an Ollama model name in the extension preferences.");
  }
  const timeoutMs = timeoutMilliseconds(preferences);

  return {
    async rewrite(request: RewriteRequest): Promise<string> {
      validateRequest(request);
      const response = await postJson(
        `${baseUrl}/api/generate`,
        {
          model,
          prompt: request.text,
          system: systemInstruction(request.instruction),
          stream: false,
        },
        { timeoutMs, provider: "ollama" },
      );

      if (
        typeof response !== "object" ||
        response === null ||
        !("response" in response) ||
        typeof response.response !== "string"
      ) {
        throw new Error("Ollama returned an unexpected response; expected a text response.");
      }
      return requireNonEmptyOutput(response.response, "Ollama");
    },
  };
}
