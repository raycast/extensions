import { buildChatCompletionsUrl } from "./chat-completions";
import type { ModelRef } from "../types";

export interface ConnectionResult {
  ok: boolean;
  message: string;
}

/** Send a minimal chat request to verify a model + key actually work. */
export async function testModelConnection(modelRef: ModelRef, timeoutMs = 15000): Promise<ConnectionResult> {
  let url: string;
  try {
    url = buildChatCompletionsUrl(modelRef.baseUrl);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Invalid Base URL" };
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (modelRef.apiKey) {
    headers.Authorization = `Bearer ${modelRef.apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: modelRef.modelId,
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 1,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (response.ok) {
      return { ok: true, message: "Connection OK" };
    }
    return { ok: false, message: `HTTP ${response.status}` };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, message: "Request timed out" };
    }
    return { ok: false, message: "Connection failed" };
  } finally {
    clearTimeout(timer);
  }
}

export interface ModelTestResult {
  key: string;
  ok: boolean;
  result: ConnectionResult;
}

/**
 * Test all models in parallel, revealing each result as soon as it lands.
 * `onEach` is called once per completed model (in completion order).
 */
export async function testAllModels(
  models: ModelRef[],
  onEach?: (entry: ModelTestResult) => void,
): Promise<ModelTestResult[]> {
  return Promise.all(
    models.map(async (model) => {
      const result = await testModelConnection(model);
      const entry: ModelTestResult = { key: model.key, ok: result.ok, result };
      onEach?.(entry);
      return entry;
    }),
  );
}
