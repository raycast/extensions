import { z } from "zod";

export const API_BASE = "https://api.mistral.ai/v1";
// The catalog Mistral Vibe itself reads: only the models the subscription serves.
const CATALOG_URL = `${API_BASE}/model-catalog?surface=vibe-code`;

export const USER_AGENT = "Raycast-MistralVibe/1.0";
export const KEY_URL = "https://chat.mistral.ai/code/extensions?focus=key";

const CatalogModel = z.object({
  id: z.string(),
  label: z.string().nullish(),
  description: z.string().nullish(),
  publisher: z.string().nullish(),
  recommended: z.boolean().nullish(),
  // Set on models the current plan does not include, such as "higher_plan".
  requires: z.object({ kind: z.string() }).passthrough().nullish(),
  max_context_length: z.number().nullish(),
  parameters: z
    .object({
      temperature: z.number().nullish(),
      reasoning: z.array(z.string()).nullish(),
    })
    .passthrough()
    .nullish(),
  capabilities: z
    .object({
      completion_chat: z.boolean().nullish(),
      function_calling: z.boolean().nullish(),
      vision: z.boolean().nullish(),
    })
    .passthrough()
    .nullish(),
});

const Catalog = z.object({ models: z.array(CatalogModel) });

export type VibeModel = {
  id: string;
  title: string;
  description?: string;
  recommended: boolean;
  contextWindow?: number;
  tools: boolean;
  vision: boolean;
  reasoning: string[];
};

export class VibeError extends Error {}

export const MISSING_KEY = "Add your Mistral Vibe API key in the extension preferences, then run Refresh Models.";

export function apiKeyFrom(preferences: { apiKey?: string }) {
  return preferences.apiKey?.trim() || undefined;
}

export async function loadModels(apiKey: string): Promise<VibeModel[]> {
  const response = await fetch(CATALOG_URL, {
    headers: { Authorization: `Bearer ${apiKey}`, "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.status === 403)
    throw new VibeError("Mistral rejected the API key. Check the Vibe API Key in the extension preferences.");
  if (!response.ok) throw new VibeError(`Could not load Mistral Vibe models (HTTP ${response.status}).`);
  const catalog = Catalog.parse(await response.json());
  const seen = new Set<string>();
  return catalog.models
    .filter((model) => !model.requires && model.capabilities?.completion_chat !== false)
    .filter((model) => !seen.has(model.id) && seen.add(model.id))
    .map((model) => ({
      id: model.id,
      title: model.label ?? model.id,
      description: model.description ?? undefined,
      recommended: model.recommended ?? false,
      contextWindow: model.max_context_length ?? undefined,
      tools: model.capabilities?.function_calling ?? false,
      vision: model.capabilities?.vision ?? false,
      reasoning: model.parameters?.reasoning ?? [],
    }));
}

// Vibe defaults its own models to high reasoning; fall back to the strongest level offered.
export function defaultEffort(efforts: string[]) {
  return efforts.includes("high") ? "high" : efforts[efforts.length - 1];
}
