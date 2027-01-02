import type { LanguageModelUsage } from "ai";
import { createCatalog } from "../catalog";
import { gatewaySettings } from "../gateway-settings";
import type { Message, ModelResponse } from "../types";

export interface StreamResponse {
  fullResponse: string;
  usage: LanguageModelUsage;
  finishReason: string;
  model: string;
}

export async function streamAIResponse(
  messages: Message[],
  onUpdate: (text: string) => void,
  model: string,
  effort?: string,
): Promise<StreamResponse> {
  const settings = gatewaySettings();
  const { modelId, ...options } = createCatalog(settings).requestOptions(model, effort);
  const { streamText } = await import("ai");
  const { createGateway } = await import("@ai-sdk/gateway");
  const gateway = createGateway({ apiKey: settings.apiKey });
  const result = streamText({ model: gateway(modelId), messages, ...options });
  let fullResponse = "";
  for await (const textPart of result.textStream) {
    fullResponse += textPart;
    onUpdate(fullResponse);
  }
  return { fullResponse, usage: await result.usage, finishReason: await result.finishReason, model };
}

export async function askMultipleModels(
  messages: Message[],
  models: string[],
  onUpdateModel?: (model: string, text: string) => void,
  effort?: string,
): Promise<ModelResponse[]> {
  return Promise.all(
    models.map(async (model): Promise<ModelResponse> => {
      try {
        const { fullResponse } = await streamAIResponse(
          messages,
          (text) => onUpdateModel?.(model, text),
          model,
          effort,
        );
        return { model, response: fullResponse, status: "completed" };
      } catch (error) {
        return {
          model,
          response: "",
          status: "error",
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    }),
  );
}
