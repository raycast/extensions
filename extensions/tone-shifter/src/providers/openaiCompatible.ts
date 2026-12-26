import {
  ExtensionPreferences,
  LLMProvider,
  RewriteRequest,
  requireNonEmptyOutput,
  systemInstruction,
  timeoutMilliseconds,
  validateRequest,
} from "./types";
import { normalizeBaseUrl, postJson } from "./http";

export function createOpenAICompatibleProvider(preferences: ExtensionPreferences): LLMProvider {
  const baseUrl = normalizeBaseUrl(preferences.openAIBaseUrl, "OpenAI-compatible");
  const model = preferences.openAIModel?.trim();
  if (!model) {
    throw new Error("Set an OpenAI-compatible model name in the extension preferences.");
  }
  const apiKey = preferences.openAIApiKey?.trim();
  const timeoutMs = timeoutMilliseconds(preferences);

  return {
    async rewrite(request: RewriteRequest): Promise<string> {
      validateRequest(request);
      const response = await postJson(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages: [
            { role: "system", content: systemInstruction(request.instruction) },
            { role: "user", content: request.text },
          ],
          stream: false,
        },
        { timeoutMs, provider: "openai-compatible", apiKey },
      );

      if (typeof response !== "object" || response === null) {
        throw new Error("OpenAI-compatible provider returned an unexpected response object.");
      }
      if ("error" in response && response.error) {
        throw new Error("Provider rejected the rewrite. Check the model, API key and usage limits.");
      }

      const choices = "choices" in response && Array.isArray(response.choices) ? response.choices : [];
      const firstChoice: unknown = choices[0];
      const message =
        typeof firstChoice === "object" && firstChoice !== null && "message" in firstChoice
          ? firstChoice.message
          : undefined;
      const content =
        typeof message === "object" && message !== null && "content" in message
          ? message.content
          : undefined;
      if (typeof content !== "string") {
        throw new Error("OpenAI-compatible provider returned no text in the first completion choice.");
      }
      return requireNonEmptyOutput(content, "OpenAI-compatible provider");
    },
  };
}
