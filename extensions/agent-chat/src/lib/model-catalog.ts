import { completionURL } from "./model.ts";

export const providerPresets = [
  { name: "DeepSeek", endpoint: "https://api.deepseek.com/v1" },
  { name: "OpenAI", endpoint: "https://api.openai.com/v1" },
  { name: "Ollama (Local)", endpoint: "http://localhost:11434/v1" },
] as const;

export async function fetchModelCatalog(
  endpoint: string,
  key: string | undefined,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<string[]> {
  const url = new URL(completionURL(endpoint));
  url.pathname = url.pathname.replace(/\/chat\/completions$/, "/models");
  const response = await request(url, {
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Model list unavailable (HTTP ${response.status}).`);
  }
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    !("data" in payload) ||
    !Array.isArray(payload.data)
  )
    throw new Error(
      "This endpoint does not return an OpenAI-compatible model list.",
    );
  const models = new Set<string>();
  for (const item of payload.data) {
    if (typeof item?.id === "string" && item.id.trim())
      models.add(item.id.trim());
  }
  return [...models].sort();
}
