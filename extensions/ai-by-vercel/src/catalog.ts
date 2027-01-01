import { createHash } from "node:crypto";
import type { Cache } from "@raycast/api";
import { z } from "zod";

const gateway = "https://ai-gateway.vercel.sh";
const agentCatalog = gateway + "/coding-agent/v1/models";
const fullCatalog = gateway + "/v1/models";
// Existing Raycast selections and Ask conversations store the unmodified Gateway ID.
const tokenPassPrefix = "token-pass/";
const efforts = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
type Effort = (typeof efforts)[number];

const catalogSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      description: z.string().nullish(),
      type: z.string(),
      context_window: z.number().nonnegative().nullish(),
      tags: z.array(z.string()).optional(),
      temperature: z.boolean().optional(),
      supported_parameters: z.array(z.string()).optional(),
      modalities: z.object({ input: z.array(z.string()), output: z.array(z.string()) }).optional(),
      token_pass: z
        .unknown()
        .optional()
        .transform((flag) => flag === true),
      reasoning_options: z.array(z.object({ type: z.string(), values: z.array(z.string()).optional() })).optional(),
    }),
  ),
});

export interface ModelChoice {
  id: string;
  title: string;
  efforts: Effort[];
}

export function isTokenPassModel(id: string) {
  return id.startsWith(tokenPassPrefix);
}

function gatewayModelId(id: string) {
  return isTokenPassModel(id) ? id.slice(tokenPassPrefix.length) : id;
}

export function modelTitle(id: string, name = gatewayModelId(id)) {
  return `${name} (${isTokenPassModel(id) ? "Vercel Token Pass" : "Vercel"})`;
}

export function selectedModel(models: ModelChoice[], id?: string) {
  if (id === undefined) return models[0];
  // Older chats stored bare IDs even in Token Pass only mode. Never substitute a paid route for a pass selection.
  return models.find((model) => model.id === id) ?? models.find((model) => model.id === tokenPassPrefix + id);
}

type CatalogEntry = z.infer<typeof catalogSchema>["data"][number];

function registerModels(entries: CatalogEntry[], route: "standard" | "token-pass") {
  return entries
    .filter(
      (model) =>
        model.type === "language" &&
        (route === "standard" || model.token_pass) &&
        (!model.modalities || (model.modalities.output.length === 1 && model.modalities.output[0] === "text")),
    )
    .map((model) => {
      const id = route === "token-pass" ? tokenPassPrefix + model.id : model.id;
      const values = model.reasoning_options?.find((option) => option.type === "effort")?.values;
      return {
        ...model,
        id,
        title: modelTitle(id, model.name),
        efforts: efforts.filter((effort) => values?.includes(effort)),
      };
    });
}

export interface CatalogOptions {
  apiKey: string;
  tokenPassOnly?: boolean;
  fetch?: typeof fetch;
  cache?: Pick<Cache, "get" | "set">;
}

async function fetchCatalog(url: string, apiKey: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Model discovery was denied. Check your API key and model access in extension preferences.");
    }
    throw new Error(`Could not fetch models (HTTP ${response.status}). Try refreshing models again.`);
  }
  return catalogSchema.parse(await response.json()).data;
}

export function createCatalog({
  apiKey,
  tokenPassOnly,
  fetch: fetcher = fetch,
  cache = new Map<string, string>(),
}: CatalogOptions) {
  const key = apiKey.trim();
  if (!key) throw new Error("Add your AI Gateway API key in extension preferences.");

  // Raycast loads the provider and the commands separately. Scope their shared snapshot to the active key and mode.
  const cacheKey = `models-v3-${tokenPassOnly ? "pass" : "all"}-${createHash("sha256").update(key).digest("hex")}`;
  function read(): { updated: number; choices: (ModelChoice & Partial<CatalogEntry>)[] } | undefined {
    const value = cache.get(cacheKey);
    return value ? JSON.parse(value) : undefined;
  }

  async function refresh() {
    const [regular, agent] = tokenPassOnly
      ? [[], await fetchCatalog(agentCatalog, key, fetcher)]
      : await Promise.all([
          fetchCatalog(fullCatalog, key, fetcher),
          fetchCatalog(agentCatalog, key, fetcher).catch(() => undefined),
        ]);
    const passModels = agent
      ? registerModels(agent, "token-pass")
      : (read()?.choices.filter(({ id }) => isTokenPassModel(id)) ?? []);
    const models = [...registerModels(regular, "standard"), ...passModels];
    const choices = models.map((model) => {
      const { id, title, efforts } = model;
      // Only Token Pass entries in the full catalog need their capabilities for a partial refresh.
      return !tokenPassOnly && isTokenPassModel(id) ? model : { id, title, efforts };
    });
    // A failed request is not an empty catalog. Retry on the next lookup instead of waiting an hour.
    cache.set(cacheKey, JSON.stringify({ updated: agent ? Date.now() : 0, choices }));
    if (!choices.length) {
      throw new Error(
        tokenPassOnly
          ? "No matching Token Pass models. Check the subscription for this API key and refresh."
          : "No matching AI Gateway models found. Check your model access and refresh.",
      );
    }
    return models;
  }

  async function commandModels(preferred: string) {
    const saved = read();
    // Ask also works when the native model provider is disabled and Raycast isn't refreshing it.
    const choices =
      saved?.choices.length && Date.now() - saved.updated < 60 * 60 * 1000 ? saved.choices : await refresh();
    if (tokenPassOnly || !preferred) return choices;
    const pins = preferred.split(",").map((id) => id.trim());
    const priority = (model: ModelChoice) => {
      const index = pins.indexOf(gatewayModelId(model.id));
      return index === -1 ? pins.length : index;
    };
    return choices.sort((a, b) => priority(a) - priority(b));
  }

  function requestOptions(id: string, effort?: string) {
    const choice = read()?.choices.find((model) => model.id === id);
    const isTokenPass = isTokenPassModel(id);
    if (tokenPassOnly && !isTokenPass) throw new Error("Select a Token Pass model or refresh the model list.");
    if (isTokenPass && !choice) throw new Error("This Token Pass model is unavailable. Refresh the model list.");
    return {
      modelId: gatewayModelId(id),
      providerOptions: isTokenPass ? { gateway: { only: ["token-pass"] } } : undefined,
      reasoning: choice?.efforts.find((level) => level === effort),
    };
  }

  return { refresh, commandModels, requestOptions };
}

export function commonEfforts(models: ModelChoice[]) {
  return models[0]?.efforts.filter((level) => models.every((model) => model.efforts.includes(level))) ?? [];
}

// Raycast needs an initial selection, but the Gateway catalog only lists supported levels.
export function initialEffort(options: Effort[]) {
  if (options.includes("high")) return "high";
  if (options.includes("medium")) return "medium";
  if (options.includes("low")) return "low";
  return options[0];
}
