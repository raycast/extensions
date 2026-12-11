import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { getSettings } from "@/lib/preferences";
import { getSpawnEnv, resolveAgentDir } from "@/lib/shell-env";

/** A model Unharnessed can use now: one from a provider you are logged in to. */
export interface ModelInfo {
  provider: string;
  id: string;
  /** `provider/id`, the form `--model` accepts. */
  value: string;
  /** The catalog's display name ("Claude Haiku 5.5"), else the id. */
  name: string;
  /** US dollars per million input and output tokens, when the catalog gives them. */
  cost?: { input: number; output: number };
  context?: string;
  thinking: boolean;
}

/** What Unharnessed's model catalog says about one model. */
export interface CatalogEntry {
  provider: string;
  id: string;
  name: string;
  cost?: { input: number; output: number };
}

/** The catalogs Unharnessed caches in `<agent dir>/models`, the additions last so they win. */
const CATALOG_FILES = ["provider-model-catalog.v1.json", "model-additions-cache.json"];

/**
 * Display names and prices from the model catalogs Unharnessed downloads and caches,
 * keyed by `provider/id`. Empty when the cache is missing or unreadable.
 */
export async function readModelCatalog(): Promise<Map<string, CatalogEntry>> {
  const folder = path.join(await resolveAgentDir(), "models");
  const catalog = new Map<string, CatalogEntry>();
  for (const file of CATALOG_FILES) {
    let models: unknown;
    try {
      const raw = JSON.parse(await fs.promises.readFile(path.join(folder, file), "utf8")) as {
        payload?: { models?: unknown };
      };
      models = raw.payload?.models;
    } catch {
      continue;
    }
    if (!Array.isArray(models)) continue;
    for (const model of models as Record<string, unknown>[]) {
      if (typeof model?.provider !== "string" || typeof model.id !== "string" || typeof model.name !== "string") {
        continue;
      }
      const cost = model.cost as { input?: unknown; output?: unknown } | undefined;
      catalog.set(`${model.provider}/${model.id}`, {
        provider: model.provider,
        id: model.id,
        name: model.name,
        cost:
          typeof cost?.input === "number" && typeof cost.output === "number"
            ? { input: cost.input, output: cost.output }
            : undefined,
      });
    }
  }
  return catalog;
}

/** A model's display name: by `provider/id`, or by a bare id (as runs report it), else the value itself. */
export function modelName(value: string, catalog: Map<string, CatalogEntry>): string {
  const exact = catalog.get(value);
  if (exact) return exact.name;
  if (!value.includes("/")) {
    for (const entry of catalog.values()) if (entry.id === value) return entry.name;
  }
  return value;
}

/** "$0.10 / $0.50": input and output prices per million tokens. */
export function formatModelCost(cost: { input: number; output: number }): string {
  const price = (value: number) => `$${value < 1 ? value.toFixed(2) : String(Number(value.toFixed(2)))}`;
  return `${price(cost.input)} / ${price(cost.output)}`;
}

/**
 * Reads the table `unharnessed model list` prints:
 * `provider  model  context  max-out  thinking  images`, one model per line after the header.
 */
export function parseModelList(output: string): ModelInfo[] {
  const lines = output.split(/\r?\n/).map((line) => line.trim().split(/\s+/));
  // Without a provider logged in, the command prints a sentence instead of the table.
  const header = lines.findIndex((cells) => cells[0] === "provider" && cells[1] === "model");
  if (header === -1) return [];
  const models: ModelInfo[] = [];
  for (const [provider, id, context, , thinking] of lines.slice(header + 1)) {
    if (!provider || !id) continue;
    models.push({ provider, id, value: `${provider}/${id}`, name: id, context, thinking: thinking === "yes" });
  }
  return models;
}

/** The models of every provider Unharnessed is logged in to, from `unharnessed model list`. */
export async function listModels(): Promise<ModelInfo[]> {
  const { binary } = getSettings();
  const env = await getSpawnEnv();
  const output = await new Promise<string>((resolve, reject) => {
    execFile(binary, ["model", "list"], { env, timeout: 15_000, windowsHide: true }, (error, stdout) =>
      error ? reject(new Error(`Could not list models: ${error.message}`)) : resolve(stdout),
    );
  });
  const catalog = await readModelCatalog();
  return parseModelList(output).map((model) => {
    const entry = catalog.get(model.value);
    return entry ? { ...model, name: entry.name, cost: entry.cost } : model;
  });
}

/** Models keyed by provider, in list order. */
export function groupByProvider(models: ModelInfo[]): Map<string, ModelInfo[]> {
  const groups = new Map<string, ModelInfo[]>();
  for (const model of models) groups.set(model.provider, [...(groups.get(model.provider) ?? []), model]);
  return groups;
}
