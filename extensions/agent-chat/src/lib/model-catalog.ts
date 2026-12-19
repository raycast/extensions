import { completionURL, DEFAULT_MODEL } from "./model.ts";

export const providerPresets = [
  {
    id: "deepseek",
    name: "DeepSeek",
    endpoint: "https://api.deepseek.com/v1",
    model: DEFAULT_MODEL,
  },
  {
    id: "openai",
    name: "OpenAI",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    id: "ollama",
    name: "Ollama (Local)",
    endpoint: "http://localhost:11434/v1",
    model: "llama3.2",
  },
] as const;

type ProviderChoice =
  (typeof providerPresets)[number]["id"] | "automatic" | "custom";

export type ProviderPreferences = {
  provider?: ProviderChoice;
  endpoint?: string;
  model?: string;
};

export function providerConnection({
  provider = "automatic",
  endpoint,
  model,
}: ProviderPreferences) {
  const preset = providerPresets.find((item) => item.id === provider);
  if (preset)
    return {
      name: preset.name,
      endpoint: preset.endpoint,
      model: model?.trim() || preset.model,
    };

  const customEndpoint = endpoint?.trim();
  if (provider === "custom" && !customEndpoint)
    throw new Error("Enter a Custom API Endpoint in Extension Preferences.");
  if (provider === "custom" && !model?.trim())
    throw new Error(
      "Enter a Model ID for your custom endpoint in Extension Preferences.",
    );

  // Automatic preserves the endpoint and model used before provider presets existed.
  const url = customEndpoint || providerPresets[0].endpoint;
  const destination = completionURL(url);
  const known = providerPresets.find(
    (item) => completionURL(item.endpoint) === destination,
  );
  return {
    name: known?.name ?? "Custom",
    endpoint: url,
    model: model?.trim() || DEFAULT_MODEL,
  };
}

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
